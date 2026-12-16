import { Link } from 'react-router-dom';

export default function Footer() {
    return (
        <footer className="market-footer">
            <div className="page-width flex flex-wrap gap-5 items-center">
                <Link className="font-display font-extrabold text-xl mr-auto" to="/">RentoQuick</Link>
                <Link to="/listings">Browse rentals</Link>
                <Link to="/listings/new">List an item</Link>
                <Link to="/bookings">Bookings</Link>
                <Link to="/messages">Messages</Link>
                <Link to="/disputes">Resolution center</Link>
            </div>
        </footer>
    );
}
