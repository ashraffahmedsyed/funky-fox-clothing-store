import React, { useState, useEffect } from 'react';
import { compareCartStates, calculateCartTotals, formatCartForDisplay } from '../utils/cartUtils';

const CartMergeModal = ({ 
  guestCart = [], 
  serverCart = [], 
  mergedCart = [], 
  onConfirm, 
  onCancel,
  isVisible 
}) => {
  const [selectedStrategy, setSelectedStrategy] = useState('merge');
  const [previewCart, setPreviewCart] = useState([]);

  useEffect(() => {
    // Update preview based on selected strategy
    if (selectedStrategy === 'merge') {
      setPreviewCart(mergedCart);
    } else if (selectedStrategy === 'replace' || selectedStrategy === 'client') {
      setPreviewCart(guestCart);
    }
  }, [selectedStrategy, mergedCart, guestCart]);

  if (!isVisible) return null;

  const guestTotals = calculateCartTotals(guestCart);
  const serverTotals = calculateCartTotals(serverCart);
  const previewTotals = calculateCartTotals(previewCart);

  const formatPrice = (price) => {
    return new Intl.NumberFormat('en-IN', {
      style: 'currency',
      currency: 'INR'
    }).format(price);
  };

  const strategyOptions = [
    {
      value: 'merge',
      title: 'Merge Carts',
      description: 'Combine items from both carts. Quantities will be added together for identical items.',
      icon: '🔄'
    },
    {
      value: 'replace',
      title: 'Keep Local Cart',
      description: 'Replace your saved cart with the current local cart items.',
      icon: '📱'
    },
    {
      value: 'client',
      title: 'Keep Local Cart',
      description: 'Use only the items from your local cart.',
      icon: '💻'
    }
  ];

  return (
    <div className="fixed inset-0 bg-black bg-opacity-50 flex items-center justify-center z-50 p-4">
      <div className="bg-white rounded-lg max-w-4xl w-full max-h-[90vh] overflow-y-auto">
        {/* Header */}
        <div className="border-b border-gray-200 p-6">
          <div className="flex items-center justify-between">
            <div>
              <h2 className="text-2xl font-bold text-gray-900">Merge Your Cart</h2>
              <p className="text-gray-600 mt-1">
                We found items in both your local cart and saved cart. Choose how to combine them.
              </p>
            </div>
            <button
              onClick={onCancel}
              className="text-gray-400 hover:text-gray-600 transition-colors"
            >
              <svg className="w-6 h-6" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M6 18L18 6M6 6l12 12" />
              </svg>
            </button>
          </div>
        </div>

        {/* Strategy Selection */}
        <div className="p-6 border-b border-gray-200">
          <h3 className="text-lg font-semibold text-gray-900 mb-4">Choose Merge Strategy</h3>
          <div className="grid gap-4">
            {strategyOptions.slice(0, 2).map((option) => (
              <label
                key={option.value}
                className={`flex items-start p-4 border rounded-lg cursor-pointer transition-all ${
                  selectedStrategy === option.value
                    ? 'border-blue-500 bg-blue-50'
                    : 'border-gray-200 hover:border-gray-300'
                }`}
              >
                <input
                  type="radio"
                  name="strategy"
                  value={option.value}
                  checked={selectedStrategy === option.value}
                  onChange={(e) => setSelectedStrategy(e.target.value)}
                  className="sr-only"
                />
                <div className="flex items-center">
                  <div className="text-2xl mr-3">{option.icon}</div>
                  <div>
                    <div className="font-medium text-gray-900">{option.title}</div>
                    <div className="text-sm text-gray-600">{option.description}</div>
                  </div>
                  {selectedStrategy === option.value && (
                    <div className="ml-auto text-blue-500">
                      <svg className="w-5 h-5" fill="currentColor" viewBox="0 0 20 20">
                        <path fillRule="evenodd" d="M10 18a8 8 0 100-16 8 8 0 000 16zm3.707-9.293a1 1 0 00-1.414-1.414L9 10.586 7.707 9.293a1 1 0 00-1.414 1.414l2 2a1 1 0 001.414 0l4-4z" clipRule="evenodd" />
                      </svg>
                    </div>
                  )}
                </div>
              </label>
            ))}
          </div>
        </div>

        {/* Cart Comparison */}
        <div className="p-6">
          <div className="grid md:grid-cols-3 gap-6">
            {/* Local Cart */}
            <div className="space-y-4">
              <h4 className="text-lg font-semibold text-gray-900 flex items-center">
                <span className="text-orange-500 mr-2">📱</span>
                Local Cart
              </h4>
              <div className="bg-orange-50 rounded-lg p-4">
                <div className="text-sm text-gray-600 mb-2">
                  {guestTotals.itemCount} items • {guestTotals.totalQty} total qty
                </div>
                <div className="text-lg font-semibold text-orange-600">
                  {formatPrice(guestTotals.subtotal)}
                </div>
              </div>
              <div className="space-y-2 max-h-40 overflow-y-auto">
                {formatCartForDisplay(guestCart).slice(0, 3).map((item, index) => (
                  <div key={index} className="flex items-center space-x-2 text-sm">
                    {item.image && (
                      <img src={item.image} alt={item.title} className="w-8 h-8 object-cover rounded" />
                    )}
                    <div className="flex-1 min-w-0">
                      <div className="truncate font-medium">{item.title}</div>
                      <div className="text-gray-500">{item.size} • Qty: {item.qty}</div>
                    </div>
                  </div>
                ))}
                {guestCart.length > 3 && (
                  <div className="text-sm text-gray-500">+{guestCart.length - 3} more items</div>
                )}
              </div>
            </div>

            {/* Saved Cart */}
            <div className="space-y-4">
              <h4 className="text-lg font-semibold text-gray-900 flex items-center">
                <span className="text-blue-500 mr-2">☁️</span>
                Saved Cart
              </h4>
              <div className="bg-blue-50 rounded-lg p-4">
                <div className="text-sm text-gray-600 mb-2">
                  {serverTotals.itemCount} items • {serverTotals.totalQty} total qty
                </div>
                <div className="text-lg font-semibold text-blue-600">
                  {formatPrice(serverTotals.subtotal)}
                </div>
              </div>
              <div className="space-y-2 max-h-40 overflow-y-auto">
                {formatCartForDisplay(serverCart).slice(0, 3).map((item, index) => (
                  <div key={index} className="flex items-center space-x-2 text-sm">
                    {item.image && (
                      <img src={item.image} alt={item.title} className="w-8 h-8 object-cover rounded" />
                    )}
                    <div className="flex-1 min-w-0">
                      <div className="truncate font-medium">{item.title}</div>
                      <div className="text-gray-500">{item.size} • Qty: {item.qty}</div>
                    </div>
                  </div>
                ))}
                {serverCart.length > 3 && (
                  <div className="text-sm text-gray-500">+{serverCart.length - 3} more items</div>
                )}
              </div>
            </div>

            {/* Preview Result */}
            <div className="space-y-4">
              <h4 className="text-lg font-semibold text-gray-900 flex items-center">
                <span className="text-green-500 mr-2">✨</span>
                Result Preview
              </h4>
              <div className="bg-green-50 rounded-lg p-4">
                <div className="text-sm text-gray-600 mb-2">
                  {previewTotals.itemCount} items • {previewTotals.totalQty} total qty
                </div>
                <div className="text-lg font-semibold text-green-600">
                  {formatPrice(previewTotals.subtotal)}
                </div>
              </div>
              <div className="space-y-2 max-h-40 overflow-y-auto">
                {formatCartForDisplay(previewCart).slice(0, 3).map((item, index) => (
                  <div key={index} className="flex items-center space-x-2 text-sm">
                    {item.image && (
                      <img src={item.image} alt={item.title} className="w-8 h-8 object-cover rounded" />
                    )}
                    <div className="flex-1 min-w-0">
                      <div className="truncate font-medium">{item.title}</div>
                      <div className="text-gray-500">{item.size} • Qty: {item.qty}</div>
                    </div>
                  </div>
                ))}
                {previewCart.length > 3 && (
                  <div className="text-sm text-gray-500">+{previewCart.length - 3} more items</div>
                )}
              </div>
            </div>
          </div>
        </div>

        {/* Action Buttons */}
        <div className="border-t border-gray-200 p-6">
          <div className="flex items-center justify-between">
            <button
              onClick={onCancel}
              className="px-6 py-2 text-gray-600 hover:text-gray-800 font-medium transition-colors"
            >
              Cancel
            </button>
            <div className="flex space-x-3">
              <button
                onClick={() => onConfirm('keep-local')}
                className="px-6 py-2 bg-gray-100 hover:bg-gray-200 text-gray-800 font-medium rounded-lg transition-colors"
              >
                Keep Local Only
              </button>
              <button
                onClick={() => onConfirm(selectedStrategy)}
                className="px-6 py-2 bg-blue-600 hover:bg-blue-700 text-white font-medium rounded-lg transition-colors"
              >
                {selectedStrategy === 'merge' ? 'Merge Carts' : 'Use Local Cart'}
              </button>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};

export default CartMergeModal;