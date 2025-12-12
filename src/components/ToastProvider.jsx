import React, { createContext, useContext, useState, useCallback } from 'react';
import '../styles/toast.css';

const ToastContext = createContext();

let toastId = 0;

export const ToastProvider = ({ children }) => {
  const [toasts, setToasts] = useState([]);

  const removeToast = useCallback((id) => {
    setToasts(prev => prev.filter(toast => toast.id !== id));
  }, []);

  const push = useCallback((message, options = {}) => {
    const {
      type = 'info',
      duration = 5000,
      persistent = false
    } = options;

    const id = ++toastId;
    const toast = {
      id,
      message,
      type,
      persistent
    };

    setToasts(prev => [...prev, toast]);

    if (!persistent && duration > 0) {
      setTimeout(() => removeToast(id), duration);
    }

    return id;
  }, [removeToast]);

  const success = useCallback((message, options = {}) => {
    return push(message, { ...options, type: 'success' });
  }, [push]);

  const error = useCallback((message, options = {}) => {
    return push(message, { ...options, type: 'error' });
  }, [push]);

  const warning = useCallback((message, options = {}) => {
    return push(message, { ...options, type: 'warning' });
  }, [push]);

  const info = useCallback((message, options = {}) => {
    return push(message, { ...options, type: 'info' });
  }, [push]);

  const clear = useCallback(() => {
    setToasts([]);
  }, []);

  const toast = {
    push,
    success,
    error,
    warning,
    info,
    clear,
    remove: removeToast
  };

  return (
    <ToastContext.Provider value={toast}>
      {children}
      <ToastContainer toasts={toasts} onRemove={removeToast} />
    </ToastContext.Provider>
  );
};

const ToastContainer = ({ toasts, onRemove }) => {
  if (toasts.length === 0) return null;

  return (
    <div 
      className="toast-container"
      aria-live="polite"
      aria-label="Notifications"
    >
      {toasts.map(toast => (
        <Toast
          key={toast.id}
          toast={toast}
          onRemove={onRemove}
        />
      ))}
    </div>
  );
};

const Toast = ({ toast, onRemove }) => {
  const handleClose = () => {
    onRemove(toast.id);
  };

  const getIcon = () => {
    switch (toast.type) {
      case 'success':
        return '✓';
      case 'error':
        return '✕';
      case 'warning':
        return '⚠';
      case 'info':
      default:
        return 'ℹ';
    }
  };

  return (
    <div 
      className={`toast toast--${toast.type}`}
      role="alert"
      aria-live="assertive"
    >
      <div className="toast__icon">
        {getIcon()}
      </div>
      <div className="toast__content">
        <div className="toast__message">
          {toast.message}
        </div>
      </div>
      <button
        className="toast__close"
        onClick={handleClose}
        aria-label="Close notification"
        type="button"
      >
        ×
      </button>
    </div>
  );
};

export const useToast = () => {
  const context = useContext(ToastContext);
  if (!context) {
    throw new Error('useToast must be used within a ToastProvider');
  }
  return context;
};