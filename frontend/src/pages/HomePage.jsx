import { lazy, Suspense } from "react";
import Hero from "../components/site/Hero";
import Categories from "../components/site/Categories";
import FeaturedListings from "../components/site/FeaturedListings";

// Lazy load below-fold sections
const HowItWorks = lazy(() => import("../components/site/HowItWorks"));
const FAQ = lazy(() => import("../components/site/FAQ"));

const SectionFallback = () => (
    <div className="h-32 flex items-center justify-center">
        <div className="w-6 h-6 border-2 border-primary-500 border-t-transparent rounded-full animate-spin" />
    </div>
);

export default function HomePage() {
    return (
        <div>
            <Hero />
            <Categories />
            <FeaturedListings />
            <Suspense fallback={<SectionFallback />}><HowItWorks /></Suspense>
            <Suspense fallback={<SectionFallback />}><FAQ /></Suspense>
        </div>
    );
}