// Utility functions for chunked bulk operations with retry logic and cancellation

/**
 * Split array into chunks of specified size
 * @param {Array} array - Array to chunk
 * @param {number} size - Size of each chunk
 * @returns {Array} Array of chunks
 */
export const chunkArray = (array, size) => {
  const chunks = [];
  for (let i = 0; i < array.length; i += size) {
    chunks.push(array.slice(i, i + size));
  }
  return chunks;
};

/**
 * Process chunks with retry logic, progress tracking, and cancellation
 * @param {Array} chunks - Array of chunks to process
 * @param {Function} fn - Function to process each chunk (returns Promise)
 * @param {Object} options - Processing options
 * @param {Function} options.onProgress - Progress callback (completedChunks, totalChunks, itemsProcessed)
 * @param {Function} options.onChunkComplete - Chunk completion callback (chunkIndex, result)
 * @param {Function} options.onError - Error callback (chunkIndex, error, attemptNumber)
 * @param {AbortSignal} options.signal - Cancellation signal
 * @param {number} options.concurrency - Number of concurrent requests (default: 1)
 * @param {number} options.maxRetries - Maximum retry attempts per chunk (default: 2)
 * @returns {Promise<Object>} Results with success/failed counts and failed IDs
 */
export const processChunksSequential = async (chunks, fn, options = {}) => {
  const {
    onProgress = () => {},
    onChunkComplete = () => {},
    onError = () => {},
    signal,
    concurrency = 1,
    maxRetries = 2
  } = options;

  const results = {
    totalChunks: chunks.length,
    completedChunks: 0,
    successfulChunks: 0,
    failedChunks: 0,
    totalItems: chunks.reduce((sum, chunk) => sum + chunk.length, 0),
    processedItems: 0,
    successfulItems: 0,
    failedItems: 0,
    failedIds: [],
    chunkResults: [],
    cancelled: false
  };

  // Track failed chunks for retry
  const failedChunksData = new Map();

  const processChunk = async (chunk, chunkIndex, retryCount = 0) => {
    try {
      // Check for cancellation
      if (signal?.aborted) {
        throw new Error('Operation cancelled');
      }

      // Exponential backoff for retries: 800ms, 1600ms, 3200ms
      if (retryCount > 0) {
        const delay = 800 * Math.pow(2, retryCount - 1);
        await new Promise(resolve => setTimeout(resolve, delay));
      }

      const result = await fn(chunk);
      
      // Track success
      results.chunkResults[chunkIndex] = { 
        success: true, 
        count: result.count || chunk.length,
        attempt: retryCount + 1
      };
      
      results.successfulChunks++;
      results.processedItems += chunk.length;
      results.successfulItems += chunk.length;

      onChunkComplete(chunkIndex, result);
      
      return result;
    } catch (error) {
      if (signal?.aborted || error.message === 'Operation cancelled') {
        results.cancelled = true;
        throw error;
      }

      onError(chunkIndex, error, retryCount + 1);

      if (retryCount < maxRetries) {
        // Retry the chunk
        return await processChunk(chunk, chunkIndex, retryCount + 1);
      } else {
        // Mark as failed after max retries
        results.chunkResults[chunkIndex] = { 
          success: false, 
          error: error.message,
          attempt: retryCount + 1
        };
        
        results.failedChunks++;
        results.processedItems += chunk.length;
        results.failedItems += chunk.length;
        results.failedIds.push(...chunk);
        
        failedChunksData.set(chunkIndex, chunk);
        
        // Continue processing other chunks instead of stopping
        return null;
      }
    }
  };

  if (concurrency === 1) {
    // Sequential processing
    for (let i = 0; i < chunks.length; i++) {
      if (signal?.aborted) {
        results.cancelled = true;
        break;
      }

      await processChunk(chunks[i], i);
      results.completedChunks = i + 1;
      onProgress(results.completedChunks, results.totalChunks, results.processedItems);
    }
  } else {
    // Limited concurrency processing
    const semaphore = new Array(concurrency).fill(null);
    let chunkIndex = 0;

    const processNext = async (slotIndex) => {
      while (chunkIndex < chunks.length && !signal?.aborted) {
        const currentIndex = chunkIndex++;
        const chunk = chunks[currentIndex];
        
        await processChunk(chunk, currentIndex);
        results.completedChunks++;
        onProgress(results.completedChunks, results.totalChunks, results.processedItems);
      }
    };

    // Start concurrent workers
    const workers = semaphore.map((_, index) => processNext(index));
    await Promise.all(workers);

    if (signal?.aborted) {
      results.cancelled = true;
    }
  }

  return results;
};

/**
 * Retry only failed chunks from a previous operation
 * @param {Array} failedIds - Array of failed IDs to retry
 * @param {number} chunkSize - Size of each chunk
 * @param {Function} fn - Function to process each chunk
 * @param {Object} options - Same options as processChunksSequential
 * @returns {Promise<Object>} Results of retry operation
 */
export const retryFailedChunks = async (failedIds, chunkSize, fn, options = {}) => {
  if (failedIds.length === 0) {
    return {
      totalChunks: 0,
      completedChunks: 0,
      successfulChunks: 0,
      failedChunks: 0,
      totalItems: 0,
      processedItems: 0,
      successfulItems: 0,
      failedItems: 0,
      failedIds: [],
      chunkResults: [],
      cancelled: false
    };
  }

  const retryChunks = chunkArray(failedIds, chunkSize);
  return await processChunksSequential(retryChunks, fn, options);
};

/**
 * Create an AbortController for cancellation
 * @returns {AbortController} Controller for cancelling operations
 */
export const createCancellationController = () => {
  return new AbortController();
};