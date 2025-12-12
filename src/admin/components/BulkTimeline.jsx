import React from 'react';
import '../../styles/bulkTimeline.css';

const BulkTimeline = ({
  chunks = [],
  totalChunks = 0,
  completedChunks = 0,
  processedItems = 0,
  operation = 'Processing',
  running = false
}) => {
  if (totalChunks === 0) return null;

  const getChunkStatus = (chunkIndex) => {
    if (chunkIndex < completedChunks) {
      const chunkResult = chunks[chunkIndex];
      if (chunkResult?.success === false) return 'failed';
      return 'success';
    }
    if (chunkIndex === completedChunks && running) {
      return 'processing';
    }
    return 'pending';
  };

  const getChunkIcon = (status) => {
    switch (status) {
      case 'success':
        return '✓';
      case 'failed':
        return '✕';
      case 'processing':
        return '●';
      case 'pending':
      default:
        return '○';
    }
  };

  const getChunkMessage = (chunkIndex, status) => {
    const chunkSize = chunks[chunkIndex]?.count || Math.ceil(processedItems / totalChunks);
    
    switch (status) {
      case 'success':
        return `${chunkSize} items completed`;
      case 'failed':
        const errorMsg = chunks[chunkIndex]?.error;
        return `${chunkSize} items failed${errorMsg ? `: ${errorMsg}` : ''}`;
      case 'processing':
        return `Processing ${chunkSize} items...`;
      case 'pending':
      default:
        return `${chunkSize} items pending`;
    }
  };

  // Create timeline items for all chunks
  const timelineItems = Array.from({ length: totalChunks }, (_, index) => {
    const status = getChunkStatus(index);
    return {
      index,
      status,
      icon: getChunkIcon(status),
      message: getChunkMessage(index, status)
    };
  });

  return (
    <div className="bulk-timeline" role="region" aria-label="Bulk operation progress">
      <div className="bulk-timeline__header">
        <h3 className="bulk-timeline__title">
          {operation} Timeline
        </h3>
        <div className="bulk-timeline__summary">
          {completedChunks} of {totalChunks} chunks completed
        </div>
      </div>

      <div className="bulk-timeline__container">
        {timelineItems.map((item) => (
          <div
            key={item.index}
            className={`bulk-timeline__item bulk-timeline__item--${item.status}`}
          >
            <div className="bulk-timeline__connector">
              <div className="bulk-timeline__line" />
              <div className="bulk-timeline__dot">
                <span className="bulk-timeline__icon">
                  {item.icon}
                </span>
              </div>
              {item.index < totalChunks - 1 && (
                <div className="bulk-timeline__line bulk-timeline__line--after" />
              )}
            </div>

            <div className="bulk-timeline__content">
              <div className="bulk-timeline__chunk-number">
                Chunk {item.index + 1}
              </div>
              <div className="bulk-timeline__chunk-message">
                {item.message}
              </div>
              {item.status === 'processing' && (
                <div className="bulk-timeline__spinner" aria-label="Processing">
                  <div className="bulk-timeline__spinner-dot"></div>
                  <div className="bulk-timeline__spinner-dot"></div>
                  <div className="bulk-timeline__spinner-dot"></div>
                </div>
              )}
            </div>
          </div>
        ))}
      </div>

      {running && (
        <div className="bulk-timeline__footer">
          <div className="bulk-timeline__progress-text">
            Operation in progress... 
            <span className="bulk-timeline__processed-count">
              {processedItems} items processed
            </span>
          </div>
        </div>
      )}
    </div>
  );
};

export default BulkTimeline;