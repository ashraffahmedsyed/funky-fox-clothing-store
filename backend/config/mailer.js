const nodemailer = require('nodemailer');

// Create transporter using environment variables
const transporter = nodemailer.createTransport({
  host: process.env.MAIL_HOST,
  port: process.env.MAIL_PORT || 587,
  secure: process.env.MAIL_PORT === '465', // true for 465, false for other ports
  auth: {
    user: process.env.MAIL_USER,
    pass: process.env.MAIL_PASS,
  },
});

// Verify transporter configuration
transporter.verify((error, success) => {
  if (error) {
    console.error('Mail transporter verification failed:', error.message);
  } else {
    console.log('Mail server is ready to take our messages');
  }
});

// Send new order notification
const sendNewOrderNotification = async (order) => {
  try {
    const adminEmails = process.env.ADMIN_NOTIFICATION_EMAILS?.split(',').filter(Boolean) || [];
    const fromEmail = process.env.MAIL_FROM;

    if (!fromEmail) {
      console.warn('MAIL_FROM not configured, skipping email notifications');
      return;
    }

    // Generate order summary
    const orderSummary = {
      orderId: order._id.toString(),
      shortId: order._id.toString().slice(0, 8),
      customerName: order.customerName || 'Guest',
      customerEmail: order.customerEmail || 'N/A',
      itemsCount: order.items?.length || 0,
      total: order.total || 0,
      status: order.status || 'pending',
      createdAt: order.createdAt || new Date()
    };

    // Admin notification email
    if (adminEmails.length > 0) {
      const adminHtml = `
        <h2>New Order Received - FUNKY FOX</h2>
        <div style="background: #f8f9fa; padding: 20px; border-radius: 8px; margin: 20px 0;">
          <h3>Order Details</h3>
          <p><strong>Order ID:</strong> ${orderSummary.shortId}</p>
          <p><strong>Customer:</strong> ${orderSummary.customerName}</p>
          <p><strong>Email:</strong> ${orderSummary.customerEmail}</p>
          <p><strong>Items:</strong> ${orderSummary.itemsCount} items</p>
          <p><strong>Total:</strong> ₹${orderSummary.total.toFixed(2)}</p>
          <p><strong>Status:</strong> ${orderSummary.status}</p>
          <p><strong>Date:</strong> ${orderSummary.createdAt.toLocaleDateString()}</p>
        </div>
        <p>
          <a href="${process.env.FRONTEND_URL || 'http://localhost:5173'}/admin/orders" 
             style="background: #007bff; color: white; padding: 10px 20px; text-decoration: none; border-radius: 5px;">
            View in Admin Panel
          </a>
        </p>
      `;

      const adminText = `
        New Order Received - FUNKY FOX
        
        Order ID: ${orderSummary.shortId}
        Customer: ${orderSummary.customerName}
        Email: ${orderSummary.customerEmail}
        Items: ${orderSummary.itemsCount} items
        Total: ₹${orderSummary.total.toFixed(2)}
        Status: ${orderSummary.status}
        Date: ${orderSummary.createdAt.toLocaleDateString()}
        
        View in Admin Panel: ${process.env.FRONTEND_URL || 'http://localhost:5173'}/admin/orders
      `;

      await transporter.sendMail({
        from: fromEmail,
        to: adminEmails.join(','),
        subject: `New Order ${orderSummary.shortId} - ₹${orderSummary.total.toFixed(2)}`,
        html: adminHtml,
        text: adminText
      });
    }

    // Customer confirmation email
    if (order.customerEmail) {
      const customerHtml = `
        <h2>Order Confirmation - FUNKY FOX</h2>
        <p>Dear ${orderSummary.customerName},</p>
        <p>Thank you for your order! We have received your order and it is being processed.</p>
        
        <div style="background: #f8f9fa; padding: 20px; border-radius: 8px; margin: 20px 0;">
          <h3>Your Order Summary</h3>
          <p><strong>Order ID:</strong> ${orderSummary.shortId}</p>
          <p><strong>Items:</strong> ${orderSummary.itemsCount} items</p>
          <p><strong>Total:</strong> ₹${orderSummary.total.toFixed(2)}</p>
          <p><strong>Status:</strong> ${orderSummary.status}</p>
          <p><strong>Order Date:</strong> ${orderSummary.createdAt.toLocaleDateString()}</p>
        </div>
        
        <p>You will receive another email when your order ships.</p>
        <p>Thank you for shopping with FUNKY FOX!</p>
      `;

      const customerText = `
        Order Confirmation - FUNKY FOX
        
        Dear ${orderSummary.customerName},
        
        Thank you for your order! We have received your order and it is being processed.
        
        Your Order Summary:
        Order ID: ${orderSummary.shortId}
        Items: ${orderSummary.itemsCount} items
        Total: ₹${orderSummary.total.toFixed(2)}
        Status: ${orderSummary.status}
        Order Date: ${orderSummary.createdAt.toLocaleDateString()}
        
        You will receive another email when your order ships.
        Thank you for shopping with FUNKY FOX!
      `;

      await transporter.sendMail({
        from: fromEmail,
        to: order.customerEmail,
        subject: `Order Confirmation ${orderSummary.shortId} - FUNKY FOX`,
        html: customerHtml,
        text: customerText
      });
    }

    console.log(`Order notification emails sent for order ${orderSummary.shortId}`);
  } catch (error) {
    // Log error but don't throw - email failures shouldn't break order creation
    console.error('Failed to send order notification emails:', error.message);
  }
};

module.exports = {
  transporter,
  sendNewOrderNotification
};