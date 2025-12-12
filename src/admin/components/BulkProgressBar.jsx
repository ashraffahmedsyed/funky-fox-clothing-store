import React from 'react';

const BulkProgressBar = ({ 
  totalItems = 0, 
  processedItems = 0, 
  totalChunks = 0, 
  completedChunks = 0, 
  failedCount = 0, 
  onCancel, 
  running = false,
  chunkResults = [],
  cancelled = false,
  operation = 'Processing'
}) => {
  const progressPercent = totalItems > 0 ? Math.round((processedItems / totalItems) * 100) : 0;
  const successCount = processedItems - failedCount;

  // Get latest chunk results for display (last 3)
  const recentResults = chunkResults
    .map((result, index) => ({ ...result, index }))
    .filter(result => result.success !== undefined)
    .slice(-3);

  return (
    <div className="admin-orders-progress-container">
      {/* Progress Bar */}
      <div className="admin-orders-progress-wrapper">
        <div 
          className="admin-orders-progress"
          role="progressbar"
          aria-valuenow={progressPercent}
          aria-valuemin="0"
          aria-valuemax="100"
          aria-label={`${operation} progress: ${progressPercent}% complete`}
        >
          <div 
            className="admin-orders-progress-fill"
            style={{ width: `${progressPercent}%` }}
          />
        </div>
        <span className="admin-orders-progress-percent">{progressPercent}%</span>
      </div>

      {/* Progress Text */}
      <div className="admin-orders-progress-text">
        {cancelled ? (
          <span className="admin-orders-progress-cancelled">
            Operation cancelled by user
          </span>
        ) : running ? (
          <span>
            {operation} {completedChunks} / {totalChunks} chunks — {processedItems} / {totalItems} items ({progressPercent}%)
          </span>
        ) : (
          <span>
            Completed: {successCount} successful, {failedCount} failed out of {processedItems} items
          </span>
        )}
      </div>

      {/* Chunk Results Log */}
      {recentResults.length > 0 && (
        <div className="admin-orders-chunk-log">
          <div className="admin-orders-chunk-log-title">Recent chunks:</div>
          <div className="admin-orders-chunk-log-items">
            {recentResults.map((result) => (
              <div 
                key={result.index} 
                className={`admin-orders-chunk-log-item ${
                  result.success ? 'admin-orders-chunk-log-item--success' : 'admin-orders-chunk-log-item--error'
                }`}
              >
                Chunk {result.index + 1}: {result.success ? 
                  `✓ ${result.count || 0} items` : 
                  `✗ Failed (${result.error || 'Unknown error'})`
                }
                {result.attempt > 1 && ` (attempt ${result.attempt})`}
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Action Buttons */}
      <div className="admin-orders-progress-actions">
        {running && !cancelled && onCancel && (
          <button
            onClick={onCancel}
            className="admin-orders-cancel-btn"
            aria-label="Cancel operation"
          >
            Cancel Operation
          </button>
        )}
        
        {!running && failedCount > 0 && (
          <div className="admin-orders-progress-summary">
            <span className="admin-orders-failed-count">
              {failedCount} items failed
            </span>
          </div>
        )}
      </div>

      {/* Screen Reader Updates */}
      <div 
        aria-live="polite" 
        aria-atomic="true" 
        className="admin-orders-sr-only"
      >
        {running && !cancelled ? 
          `${operation}: ${completedChunks} of ${totalChunks} chunks completed, ${processedItems} of ${totalItems} items processed` :
          cancelled ?
          'Operation was cancelled' :
          `Operation complete: ${successCount} successful, ${failedCount} failed`
        }
      </div>
    </div>
  );
};

export default BulkProgressBar;