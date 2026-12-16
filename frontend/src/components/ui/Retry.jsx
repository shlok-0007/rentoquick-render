export default function Retry({ children, onRetry }) {
    return (
        <div className="status-box" role="alert">
            {children}
            <button type="button" onClick={onRetry}>Try again</button>
        </div>
    );
}
