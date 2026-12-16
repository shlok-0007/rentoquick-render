const Listing = require('../models/Listing');
const Booking = require('../models/Booking');
const { isCloudinaryConfigured } = require('../utils/cloudinary');
const axios = require('axios').create({ timeout: 8000 }); // bound geocoding calls
const { checkListingEligibility } = require('../services/listingEligibility');

const reservedStatuses = require('../utils/reservations');
const { checkAvailability: checkBookingAvailability } = require('../services/availability');
const escapeRegex = value => String(value).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
const positiveInteger = (value, fallback) => Number.isSafeInteger(Number(value)) && Number(value) > 0 ? Number(value) : fallback;

const PAGE_SIZE = 12;
const MAX_PAGE_LIMIT = 50; // Hard ceiling to prevent unbounded queries
const listingSorts = new Set(['-createdAt', 'pricePerDay', '-pricePerDay', '-rating.average', '-views']);

// GET /api/listings
exports.getListings = async (req, res, next) => {
    try {
        const { page = 1, limit = PAGE_SIZE, search, category, city, condition,
            minPrice, maxPrice, sort = '-createdAt', available, ids, startDate, endDate, lat, lon, radius = 50 } = req.query;

        const filters = [search, category, city, condition, minPrice, maxPrice, available, ids, startDate, endDate, lat, lon];
        if (filters.some(value => value !== undefined && typeof value !== 'string')
            || [minPrice, maxPrice].some(value => value && (!Number.isFinite(Number(value)) || Number(value) < 0))
            || (minPrice && maxPrice && Number(minPrice) > Number(maxPrice))) {
            return res.status(400).json({ success: false, message: 'Invalid listing filters' });
        }

        const query = { isActive: true, deletedAt: null };
        if (category) query.category = category;
        if (city) query['location.city'] = { $regex: escapeRegex(city), $options: 'i' };
        if (condition) query.condition = condition;
        if (available !== 'false' && available !== undefined) query['availability.isAvailable'] = true;

        if (minPrice || maxPrice) {
            query.pricePerDay = {};
            if (minPrice) query.pricePerDay.$gte = Number(minPrice);
            if (maxPrice) query.pricePerDay.$lte = Number(maxPrice);
        }

        // Use $text index for full-text search when no other $or is present
        // Falls back to regex if the search contains special chars not suited for $text
        if (search) {
            const isSimpleText = /^[a-zA-Z0-9\s\u0900-\u097F]+$/.test(search);
            if (isSimpleText && !category && !city) {
                // Use the weighted text index for faster search
                query.$text = { $search: search };
            } else {
                // Fallback to regex for complex/mixed queries (city+search, etc.)
                query.$or = [
                    { title: { $regex: escapeRegex(search), $options: 'i' } },
                    { description: { $regex: escapeRegex(search), $options: 'i' } },
                    { tags: { $regex: escapeRegex(search), $options: 'i' } }
                ];
            }
        }

        if (ids) {
            // Ignore malformed ids instead of failing the whole request with a CastError.
            query._id = { $in: ids.split(',').filter(value => /^[a-f\d]{24}$/i.test(value.trim())).map(value => value.trim()).slice(0, 100) };
        }

        if (lat !== undefined || lon !== undefined) {
            const [latitude, longitude, km] = [lat, lon, radius].map(Number);
            if (!lat?.trim?.() || !lon?.trim?.() || ![latitude, longitude, km].every(Number.isFinite)
                || !['string', 'number'].includes(typeof radius)
                || Math.abs(latitude) > 90 || Math.abs(longitude) > 180 || km <= 0 || km > Math.PI * 6371) {
                return res.status(400).json({ success: false, message: 'Invalid location or radius' });
            }
            query['location.coordinates'] = { $geoWithin: { $centerSphere: [[longitude, latitude], km / 6371] } };
        }

        // Filter by date range availability
        if (startDate && endDate) {
            if (!(new Date(startDate) < new Date(endDate))) {
                return res.status(400).json({ success: false, message: 'Invalid date range' });
            }
            const conflictingBookings = await Booking.find({
                status: { $in: reservedStatuses },
                $or: [
                    { startDate: { $lt: new Date(endDate) }, endDate: { $gt: new Date(startDate) } }
                ]
            }).select('listing');

            const conflictingListingIds = conflictingBookings.map(b => b.listing);
            query._id = { ...query._id, $nin: conflictingListingIds };
        }


        // Enforce strict pagination — clamp limit to MAX_PAGE_LIMIT
        const safeLimit = Math.min(positiveInteger(limit, PAGE_SIZE), MAX_PAGE_LIMIT);
        const safePage = Math.min(positiveInteger(page, 1), 10000);
        const safeSkip = (safePage - 1) * safeLimit;

        const listings = await Listing.find(query)
            .sort(listingSorts.has(sort) ? sort : '-createdAt').sort({ _id: 1 })
            .skip(safeSkip)
            .limit(safeLimit)
            .populate('owner', 'name avatar rating location')
            .lean();

        const total = await Listing.countDocuments(query);

        res.json({
            success: true,
            listings,
            pagination: {
                total,
                page: safePage,
                totalPages: Math.ceil(total / safeLimit),
                hasPrev: safePage > 1,
                hasNext: safePage < Math.ceil(total / safeLimit),
                limit: safeLimit,
            },
        });
    } catch (err) {
        next(err);
    }
};

// GET /api/listings/featured
exports.getFeaturedListings = async (req, res, next) => {
    try {
        let listings = await Listing.find({ isActive: true, deletedAt: null, isFeatured: true })
            .limit(8)
            .populate('owner', 'name avatar rating location')
            .lean();

        if (listings.length < 4) {
            const extra = await Listing.find({ isActive: true, deletedAt: null })
                .sort('-rating.average')
                .limit(8)
                .populate('owner', 'name avatar rating location')
                .lean();

            listings = [...listings, ...extra].filter((l, i, arr) =>
                arr.findIndex(x => x._id.toString() === l._id.toString()) === i
            ).slice(0, 8);
        }

        res.json({ success: true, listings });
    } catch (err) {
        next(err);
    }
};

// GET /api/listings/:id
// NOTE: This endpoint no longer auto-increments `views`. View counting is
// done by a dedicated POST /api/listings/:id/view endpoint which dedupes
// by user id (for logged-in users) or a fingerprint (for guests) so that
// refreshing the page does NOT inflate the view count.
exports.getListing = async (req, res, next) => {
    try {
        const { id } = req.params;
        const query = id.match(/^[0-9a-fA-F]{24}$/) ? { _id: id } : { slug: id };

        const listing = await Listing.findOne(query)
            .select('-viewedBy')
            .populate('owner', 'name avatar rating location bio')
            .lean();

        if (!listing || listing.deletedAt || (!listing.isActive && req.user?.role !== 'admin'
            && (!req.user || !listing.owner?._id?.equals(req.user._id)))) {
            return res.status(404).json({ success: false, message: 'Listing not found' });
        }

        res.json({ success: true, listing });
    } catch (err) {
        next(err);
    }
};

// POST /api/listings/:id/view  — record a view (deduplicated per session/user)
exports.recordView = async (req, res, next) => {
    try {
        const { id } = req.params;
        const query = id.match(/^[0-9a-fA-F]{24}$/) ? { _id: id } : { slug: id };
        Object.assign(query, { isActive: true, deletedAt: null });

        // ── Build a viewer identifier ──
        // Logged-in users → their user id (so refresh on same account = 1 view)
        // Guests          → hash of IP + User-Agent (so refresh on same browser = 1 view)
        const crypto = require('crypto');
        let viewerId, viewerKind;
        if (req.user?._id) {
            viewerId = String(req.user._id);
            viewerKind = 'user';
        } else {
            const ip = req.ip || req.socket?.remoteAddress || 'unknown';
            const ua = req.headers['user-agent'] || 'unknown';
            viewerId = crypto.createHash('sha256').update(`${ip}|${ua}`).digest('hex').slice(0, 24);
            viewerKind = 'anon';
        }

        // 24-hour dedup window — same viewer within 24h = no increment
        const since = new Date(Date.now() - 24 * 60 * 60 * 1000);
        const updated = await Listing.findOneAndUpdate(
            {
                ...query,
                viewedBy: { $not: { $elemMatch: { id: viewerId, kind: viewerKind, at: { $gt: since } } } },
            },
            {
                $inc: { views: 1 },
                $push: {
                    viewedBy: {
                        $each: [{ id: viewerId, kind: viewerKind, at: new Date() }],
                        $slice: -200,
                    },
                },
            },
            { new: true }
        ).select('views').lean();
        const listing = updated || await Listing.findOne(query).select('views').lean();
        if (!listing) return res.status(404).json({ success: false, message: 'Listing not found' });
        res.json({ success: true, views: listing.views, counted: Boolean(updated) });
    } catch (err) {
        next(err);
    }
};

async function checkSavedSearches(listing) {
    try {
        const SavedSearch = require('../models/SavedSearch');
        const { sendNotification } = require('../utils/notifications');

        const matches = await SavedSearch.find({
            alertEnabled: true,
            // Date-specific availability watchers are also SavedSearch rows but
            // have no filters; they must not match every new listing.
            'availability.listing': null,
            user: { $ne: listing.owner },
            $or: [
                { 'filters.category': listing.category },
                { 'filters.category': { $exists: false } },
                { 'filters.category': null }
            ],
        }).select('user name filters');

        const listingCity = String(listing.location?.city || '').toLowerCase();
        for (const search of matches) {
            const f = search.filters || {};
            // Saved city is a substring filter on the listing city (same as search).
            if (f.city && !listingCity.includes(f.city.toLowerCase())) continue;
            if (f.condition && listing.condition !== f.condition) continue;
            if (f.minPrice && listing.pricePerDay < f.minPrice) continue;
            if (f.maxPrice && listing.pricePerDay > f.maxPrice) continue;
            if (f.search && !listing.title.toLowerCase().includes(f.search.toLowerCase())) continue;

            await sendNotification({
                recipient: search.user,
                type: 'system',
                title: 'New Match for Your Saved Search! ✨',
                content: `A new ${listing.title} was listed in ${listing.location.city} that matches your search "${search.name}".`,
                link: `/listings/${listing.slug}`
            });
        }
    } catch (err) {
        console.error('Error checking saved searches:', err);
    }
}

// POST /api/listings
exports.createListing = async (req, res, next) => {
    try {
        const item = { ...req.body };
        delete item.rentalPolicyAccepted;
        delete item.isVerifiedByAI;
        delete item.verificationDetails;
        delete item.verifiedProductId;
        const issue = checkListingEligibility(item);
        if (issue) return res.status(400).json({ success: false, ...issue });
        const listingData = { ...item, owner: req.user._id };

        // Handle image uploads if present
        if (req.files && req.files.length > 0) {
            listingData.images = req.files.map(file => ({
                url: isCloudinaryConfigured ? file.path : `/uploads/listings/${file.filename}`,
                alt: req.body.title || 'listing image'
            }));
        }

        // Geocode location to get coordinates
        if (listingData.location && listingData.location.city) {
            try {
                const apiKey = process.env.GOOGLE_MAPS_API_KEY;
                let lat, lon;

                if (apiKey) {
                    // Use Google Maps Geocoding API
                    const geoResponse = await axios.get('https://maps.googleapis.com/maps/api/geocode/json', {
                        params: {
                            address: `${listingData.location.city}, ${listingData.location.state || ''}, India`,
                            key: apiKey,
                            components: 'country:IN'
                        }
                    });

                    if (geoResponse.data.results && geoResponse.data.results.length > 0) {
                        const location = geoResponse.data.results[0].geometry.location;
                        lat = location.lat;
                        lon = location.lng;
                    }
                } else {
                    // Fallback to OpenStreetMap
                    console.warn('Google Maps API key not found, falling back to OpenStreetMap for geocoding');
                    const geoResponse = await axios.get('https://nominatim.openstreetmap.org/search', {
                        params: {
                            q: `${listingData.location.city}, ${listingData.location.state || ''}, India`,
                            format: 'json',
                            limit: 1
                        },
                        headers: {
                            'User-Agent': 'RentoQuick'
                        }
                    });

                    if (geoResponse.data && geoResponse.data.length > 0) {
                        lat = parseFloat(geoResponse.data[0].lat);
                        lon = parseFloat(geoResponse.data[0].lon);
                    }
                }

                if (lat && lon) {
                    listingData.location.coordinates = [lon, lat];
                }
            } catch (geoErr) {
                console.error('Geocoding error:', geoErr);
                // Continue without coordinates if geocoding fails
            }
        }

        const listing = await Listing.create(listingData);

        // Only alert saved searches about listings that are publicly visible.
        if (listing.isActive) checkSavedSearches(listing);

        res.status(201).json({ success: true, listing });
    } catch (err) {
        // Let the shared handler map validation/cast errors to 4xx responses.
        next(err);
    }
};

// POST /api/listings/upload
exports.uploadListingImages = async (req, res, next) => {
    try {
        if (!req.files || req.files.length === 0) {
            return res.status(400).json({ success: false, message: 'No files uploaded' });
        }

        const images = req.files.map(file => ({
            url: isCloudinaryConfigured ? file.path : `/uploads/listings/${file.filename}`,
            alt: 'uploaded image'
        }));

        res.json({ success: true, images });
    } catch (err) {
        next(err);
    }
};

// PUT /api/listings/:id
exports.updateListing = async (req, res, next) => {
    try {
        let listing = await Listing.findOne({ _id: req.params.id, deletedAt: null });
        if (!listing) return res.status(404).json({ success: false, message: 'Listing not found' });

        if (listing.owner.toString() !== req.user._id.toString() && req.user.role !== 'admin') {
            return res.status(403).json({ success: false, message: 'Not authorized' });
        }

        const allowedFields = ['title', 'description', 'category', 'condition', 'pricePerDay', 'pricePerWeek', 'pricePerMonth', 'securityDeposit', 'images', 'features', 'tags', 'availability', 'location'];
        const updates = {};
        for (const field of allowedFields) {
            if (req.body[field] !== undefined) {
                updates[field] = req.body[field];
            }
        }

        const title = updates.title ?? listing.title;
        const category = updates.category ?? listing.category;
        if (title !== listing.title || category !== listing.category) {
            const issue = checkListingEligibility({ title, category });
            if (issue) return res.status(400).json({ success: false, ...issue });
            updates.isVerifiedByAI = false;
            updates.verificationDetails = null;
            updates.verifiedProductId = null;
        }

        if (updates.availability) {
            const changes = updates.availability;
            const min = changes.minRentalDays ?? listing.availability?.minRentalDays ?? 1;
            const max = changes.maxRentalDays ?? listing.availability?.maxRentalDays ?? 30;
            if (min > max) {
                return res.status(400).json({ success: false, message: 'Maximum rental days must be at least the minimum' });
            }
            delete updates.availability;
            for (const [key, value] of Object.entries(changes)) {
                updates['availability.' + key] = value;
            }
        }

        listing = await Listing.findOneAndUpdate({ _id: req.params.id, deletedAt: null }, updates, {
            new: true,
            runValidators: true,
        });
        if (!listing) return res.status(404).json({ success: false, message: 'Listing not found' });

        res.json({ success: true, listing });
    } catch (err) {
        next(err);
    }
};

// DELETE /api/listings/:id
exports.deleteListing = async (req, res, next) => {
    try {
        const listing = await Listing.findById(req.params.id);
        if (!listing) return res.status(404).json({ success: false, message: 'Listing not found' });

        if (listing.owner.toString() !== req.user._id.toString() && req.user.role !== 'admin') {
            return res.status(403).json({ success: false, message: 'Not authorized' });
        }

        listing.isActive = false;
        listing.deletedAt = new Date();
        listing.moderationPending = false;
        await listing.save();

        res.json({ success: true, message: 'Listing deleted' });
    } catch (err) {
        next(err);
    }
};

// GET /api/listings/my
exports.getMyListings = async (req, res, next) => {
    try {
        const listings = await Listing.find({ owner: req.user._id, deletedAt: null, $or: [{ isActive: true }, { moderationPending: true }] })
            .sort('-createdAt')
            .lean();
        res.json({ success: true, listings });
    } catch (err) {
        next(err);
    }
};

// GET /api/listings/:id/availability
exports.checkAvailability = async (req, res, next) => {
    try {
        const { id } = req.params;
        const { startDate, endDate } = req.query;
        if (typeof startDate !== 'string' || typeof endDate !== 'string' || !(new Date(startDate) < new Date(endDate))) {
            return res.status(400).json({ success: false, message: 'Invalid date range' });
        }
        const query = /^[a-f\d]{24}$/i.test(id) ? { _id: id } : { slug: id };
        const listing = await Listing.findOne({ ...query, isActive: true, deletedAt: null });
        if (!listing) return res.status(404).json({ success: false, message: 'Listing not found' });

        // Same rules as quote/checkout: blocked dates, rental limits and reservations.
        const issue = await checkBookingAvailability(listing, new Date(startDate), new Date(endDate));
        res.json({ success: true, available: !issue, reason: issue || undefined, listing });
    } catch (err) {
        next(err);
    }
};

// GET /api/listings/locations/search
exports.searchLocations = async (req, res, next) => {
    try {
        const { query } = req.query;
        if (!query || query.length < 2) {
            return res.json({ success: true, suggestions: [] });
        }

        const apiKey = process.env.GOOGLE_MAPS_API_KEY;
        if (!apiKey) {
            console.warn('Google Maps API key not found, falling back to OpenStreetMap');
            // Fallback to OpenStreetMap if no API key
            const response = await axios.get('https://nominatim.openstreetmap.org/search', {
                params: {
                    q: `${query}, India`,
                    format: 'json',
                    addressdetails: 1,
                    limit: 5,
                    countrycodes: 'in'
                },
                headers: {
                    'User-Agent': 'RentoQuick'
                }
            });

            const suggestions = response.data.map(item => ({
                display_name: item.display_name,
                city: item.address.city || item.address.town || item.address.village || item.address.district || '',
                state: item.address.state || '',
                lat: parseFloat(item.lat),
                lon: parseFloat(item.lon)
            })).filter(loc => loc.city || loc.state);

            return res.json({ success: true, suggestions });
        }

        // Use Google Maps Geocoding API
        const response = await axios.get('https://maps.googleapis.com/maps/api/geocode/json', {
            params: {
                address: `${query}, India`,
                key: apiKey,
                components: 'country:IN'
            }
        });

        const suggestions = response.data.results.map(item => ({
            display_name: item.formatted_address,
            city: item.address_components.find(c => c.types.includes('locality'))?.long_name ||
                  item.address_components.find(c => c.types.includes('administrative_area_level_2'))?.long_name ||
                  item.address_components.find(c => c.types.includes('administrative_area_level_1'))?.long_name || '',
            state: item.address_components.find(c => c.types.includes('administrative_area_level_1'))?.long_name || '',
            lat: item.geometry.location.lat,
            lon: item.geometry.location.lng
        })).filter(loc => loc.city || loc.state).slice(0, 5);

        res.json({ success: true, suggestions });
    } catch (err) {
        console.error('Location search error:', err);
        res.json({ success: true, suggestions: [] });
    }
};

// GET /api/listings/locations/reverse-geocode
exports.reverseGeocode = async (req, res, next) => {
    try {
        const { lat, lon } = req.query;
        if (!lat || !lon) {
            return res.status(400).json({ success: false, message: 'Latitude and longitude required' });
        }

        const apiKey = process.env.GOOGLE_MAPS_API_KEY;
        if (!apiKey) {
            console.warn('Google Maps API key not found, falling back to OpenStreetMap');
            // Fallback to OpenStreetMap if no API key
            const response = await axios.get('https://nominatim.openstreetmap.org/reverse', {
                params: {
                    lat,
                    lon,
                    format: 'json',
                    addressdetails: 1,
                    zoom: 18
                },
                headers: {
                    'User-Agent': 'RentoQuick'
                }
            });

            const address = response.data.address;
            const location = {
                display_name: response.data.display_name,
                city: address.city || address.town || address.village || address.district || '',
                state: address.state || '',
                area: address.suburb || address.neighbourhood || address.hamlet || address.district || '',
                street: address.road || address.street || '',
                pincode: address.postcode || '',
                lat: parseFloat(lat),
                lon: parseFloat(lon)
            };

            return res.json({ success: true, location });
        }

        // Use Google Maps Geocoding API
        const response = await axios.get('https://maps.googleapis.com/maps/api/geocode/json', {
            params: {
                latlng: `${lat},${lon}`,
                key: apiKey
            }
        });

        if (!response.data.results || response.data.results.length === 0) {
            return res.status(404).json({ success: false, message: 'Location not found' });
        }

        const result = response.data.results[0];
        const components = result.address_components;

        const location = {
            display_name: result.formatted_address,
            city: components.find(c => c.types.includes('locality'))?.long_name ||
                  components.find(c => c.types.includes('administrative_area_level_2'))?.long_name ||
                  components.find(c => c.types.includes('administrative_area_level_1'))?.long_name || '',
            state: components.find(c => c.types.includes('administrative_area_level_1'))?.long_name || '',
            area: components.find(c => c.types.includes('sublocality'))?.long_name ||
                  components.find(c => c.types.includes('neighborhood'))?.long_name ||
                  components.find(c => c.types.includes('sublocality_level_1'))?.long_name || '',
            street: components.find(c => c.types.includes('route'))?.long_name || '',
            pincode: components.find(c => c.types.includes('postal_code'))?.long_name || '',
            lat: parseFloat(lat),
            lon: parseFloat(lon)
        };

        res.json({ success: true, location });
    } catch (err) {
        console.error('Reverse geocoding error:', err);
        res.status(500).json({ success: false, message: 'Failed to get location' });
    }
};

