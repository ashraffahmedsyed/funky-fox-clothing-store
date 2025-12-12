import React, { useState, useEffect, useRef } from 'react';
import '../styles/snackbar.css';

const UndoSnackbar = ({
  show = false,
  message,
  countdown = 8,
  onUndo,
  onConfirm,
  onClose
}) => {
  const [timeLeft, setTimeLeft] = useState(countdown);
  const [isRunning, setIsRunning] = useState(false);
  const intervalRef = useRef(null);

  useEffect(() => {
    if (show) {
      setTimeLeft(countdown);
      setIsRunning(true);
    } else {
      setIsRunning(false);
      if (intervalRef.current) {
        clearInterval(intervalRef.current);
        intervalRef.current = null;
      }
    }
  }, [show, countdown]);

  useEffect(() => {
    if (isRunning && timeLeft > 0) {
      intervalRef.current = setTimeout(() => {
        setTimeLeft(prev => {
          if (prev <= 1) {
            setIsRunning(false);
            onConfirm && onConfirm();
            return 0;
          }
          return prev - 1;
        });
      }, 1000);
    }

    return () => {
      if (intervalRef.current) {
        clearTimeout(intervalRef.current);
        intervalRef.current = null;
      }
    };
  }, [isRunning, timeLeft, onConfirm]);

  const handleUndo = () => {
    setIsRunning(false);
    if (intervalRef.current) {
      clearInterval(intervalRef.current);
      intervalRef.current = null;
    }
    onUndo && onUndo();
  };

  const handleClose = () => {
    setIsRunning(false);
    if (intervalRef.current) {
      clearInterval(intervalRef.current);
      intervalRef.current = null;
    }
    onClose && onClose();
  };

  if (!show) return null;

  const progress = ((countdown - timeLeft) / countdown) * 100;

  return (
    <div className="undo-snackbar" role="alert" aria-live="assertive">
      <div className="undo-snackbar__progress-track">
        <div 
          className="undo-snackbar__progress-fill"
          style={{ width: `${progress}%` }}
        />
      </div>
      
      <div className="undo-snackbar__content">
        <div className="undo-snackbar__icon">
          ⚠️
        </div>
        
        <div className="undo-snackbar__message">
          {message}
        </div>
        
        <div className="undo-snackbar__countdown">
          {timeLeft}s
        </div>
      </div>
      
      <div className="undo-snackbar__actions">
        <button
          className="undo-snackbar__button undo-snackbar__button--undo"
          onClick={handleUndo}
          disabled={!isRunning}
        >
          Undo
        </button>
        
        <button
          className="undo-snackbar__button undo-snackbar__button--close"
          onClick={handleClose}
          aria-label="Close"
        >
          ×
        </button>
      </div>
    </div>
  );
};

export default UndoSnackbar;