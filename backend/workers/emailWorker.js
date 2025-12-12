const nodemailer = require('nodemailer');
const JobResult = require('../models/JobResult');

/**
 * Email Broadcast Worker - Sends mass emails to customer lists
 * @param {Object} job - Bull job object
 * @returns {Promise<Object>} Job result
 */
module.exports = async function emailWorker(job) {
  const { 
    recipients = [], 
    subject, 
    template, 
    templateData = {}, 
    adminId, 
    options = {} 
  } = job.data;
  
  const jobId = job.id;
  const {
    batchSize = 50,
    delayBetweenBatches = 1000, // 1 second delay
    from = process.env.EMAIL_FROM || 'noreply@funkyfox.com'
  } = options;
  
  let jobResult = null;
  let processedCount = 0;
  let sentCount = 0;
  let failedEmails = [];
  const totalRecipients = recipients.length;
  
  try {
    console.log(`📧 Starting email broadcast job ${jobId} for ${totalRecipients} recipients`);
    
    // Validate email configuration
    if (!process.env.EMAIL_HOST || !process.env.EMAIL_USER) {
      throw new Error('Email configuration not found. Please check EMAIL_HOST and EMAIL_USER environment variables.');
    }
    
    // Create job result record
    jobResult = await JobResult.findOneAndUpdate(
      { jobId },
      {
        jobId,
        type: 'email-broadcast',
        adminId,
        options: { 
          totalRecipients, 
          subject, 
          template,
          batchSize 
        },
        status: 'active'
      },
      { upsert: true, new: true }
    );
    
    await jobResult.markStarted();
    await jobResult.addLog('info', 'Email broadcast job started', {
      totalRecipients,
      subject,
      template,
      batchSize
    });
    
    // Create email transporter
    const transporter = createEmailTransporter();
    
    // Verify email connection
    await transporter.verify();
    await jobResult.addLog('info', 'Email server connection verified');
    
    // Update initial progress
    await job.progress(5);
    await jobResult.updateProgress(0, totalRecipients, `Starting email broadcast to ${totalRecipients} recipients`);
    
    // Validate recipients
    const validRecipients = recipients.filter(recipient => {
      if (typeof recipient === 'string') {
        return isValidEmail(recipient);
      }
      return recipient && recipient.email && isValidEmail(recipient.email);
    });
    
    if (validRecipients.length !== totalRecipients) {
      const invalidCount = totalRecipients - validRecipients.length;
      await jobResult.addLog('warn', `Found ${invalidCount} invalid email addresses`, {
        invalidCount,
        validCount: validRecipients.length
      });
    }
    
    // Process emails in batches
    const batches = chunkArray(validRecipients, batchSize);
    
    for (let i = 0; i < batches.length; i++) {
      const batch = batches[i];
      
      // Check for job cancellation
      const jobState = await job.getState();
      if (jobState === 'failed' || jobState === 'cancelled') {
        console.log(`⚠️ Email broadcast job ${jobId} cancelled during processing`);
        break;
      }
      
      try {
        // Send batch of emails
        const batchResult = await sendEmailBatch(
          transporter, 
          batch, 
          subject, 
          template, 
          templateData, 
          from
        );
        
        processedCount += batch.length;
        sentCount += batchResult.sentCount;
        
        if (batchResult.failedEmails.length > 0) {
          failedEmails.push(...batchResult.failedEmails);
          await jobResult.addLog('warn', `Batch ${i + 1} had ${batchResult.failedEmails.length} failures`, {
            batchIndex: i,
            failedEmails: batchResult.failedEmails.map(f => f.email)
          });
        }
        
        // Update progress
        const progressPercent = Math.min(95, Math.round((processedCount / validRecipients.length) * 100));
        await job.progress(progressPercent);
        
        await jobResult.updateProgress(
          processedCount,
          validRecipients.length,
          `Sent ${sentCount}/${processedCount} emails (${failedEmails.length} failed)`
        );
        
        // Log progress every 10 batches
        if ((i + 1) % 10 === 0) {
          await jobResult.addLog('info', `Progress: ${i + 1}/${batches.length} batches completed`, {
            processedCount,
            sentCount,
            failedCount: failedEmails.length
          });
        }
        
        // Delay between batches to avoid rate limiting
        if (i < batches.length - 1 && delayBetweenBatches > 0) {
          await new Promise(resolve => setTimeout(resolve, delayBetweenBatches));
        }
        
      } catch (batchError) {
        console.error(`❌ Email batch ${i + 1} failed:`, batchError);
        
        // Add all emails in batch to failed list
        const batchFailures = batch.map(recipient => ({
          email: typeof recipient === 'string' ? recipient : recipient.email,
          error: batchError.message
        }));
        failedEmails.push(...batchFailures);
        
        await jobResult.addLog('error', `Batch ${i + 1} failed completely`, {
          batchIndex: i,
          batchSize: batch.length,
          error: batchError.message
        });
        
        // Continue with next batch unless it's a critical error
        if (batchError.code === 'EAUTH' || batchError.code === 'ECONNECTION') {
          throw batchError; // Stop processing for authentication/connection errors
        }
      }
    }
    
    // Close email transporter
    transporter.close();
    
    // Final progress update
    await job.progress(100);
    
    const summary = {
      totalRequested: totalRecipients,
      validRecipients: validRecipients.length,
      processedCount,
      sentCount,
      failedCount: failedEmails.length,
      failedEmails: failedEmails.slice(0, 50), // Limit stored failures
      subject,
      template
    };
    
    await jobResult.markCompleted({
      recordsProcessed: processedCount,
      recordsTotal: validRecipients.length,
      summary
    });
    
    await jobResult.addLog('info', 'Email broadcast completed', summary);
    
    console.log(`✅ Email broadcast job ${jobId} completed: ${sentCount}/${processedCount} emails sent`);
    
    return {
      success: true,
      sentCount,
      failedEmails,
      summary
    };
    
  } catch (error) {
    console.error(`❌ Email broadcast job ${jobId} failed:`, error);
    
    if (jobResult) {
      await jobResult.markFailed(error, job.attemptsMade);
      await jobResult.addLog('error', 'Email broadcast failed', {
        error: error.message,
        stack: error.stack,
        processedCount,
        sentCount
      });
    }
    
    throw error;
  }
};

/**
 * Create email transporter based on environment configuration
 */
function createEmailTransporter() {
  const config = {
    host: process.env.EMAIL_HOST,
    port: parseInt(process.env.EMAIL_PORT) || 587,
    secure: process.env.EMAIL_SECURE === 'true', // true for 465, false for other ports
    auth: {
      user: process.env.EMAIL_USER,
      pass: process.env.EMAIL_PASS
    }
  };
  
  // Add additional options based on email provider
  if (process.env.EMAIL_SERVICE) {
    config.service = process.env.EMAIL_SERVICE;
  }
  
  return nodemailer.createTransporter(config);
}

/**
 * Send a batch of emails
 */
async function sendEmailBatch(transporter, recipients, subject, template, templateData, from) {
  const sentEmails = [];
  const failedEmails = [];
  
  for (const recipient of recipients) {
    try {
      const email = typeof recipient === 'string' ? recipient : recipient.email;
      const name = typeof recipient === 'object' ? recipient.name : email;
      
      // Prepare email content
      const emailContent = prepareEmailContent(template, {
        ...templateData,
        recipientName: name,
        recipientEmail: email
      });
      
      const mailOptions = {
        from: from,
        to: email,
        subject: subject,
        html: emailContent.html,
        text: emailContent.text
      };
      
      // Send email
      const info = await transporter.sendMail(mailOptions);
      
      sentEmails.push({
        email,
        messageId: info.messageId,
        response: info.response
      });
      
    } catch (error) {
      console.error(`Failed to send email to ${recipient}:`, error.message);
      failedEmails.push({
        email: typeof recipient === 'string' ? recipient : recipient.email,
        error: error.message
      });
    }
  }
  
  return {
    sentCount: sentEmails.length,
    failedEmails,
    sentEmails
  };
}

/**
 * Prepare email content from template
 */
function prepareEmailContent(template, data) {
  // Simple template engine - replace {{variable}} with actual values
  const replaceVariables = (content, data) => {
    return content.replace(/\{\{(\w+)\}\}/g, (match, variable) => {
      return data[variable] || match;
    });
  };
  
  // Default templates
  const templates = {
    orderConfirmation: {
      html: `
        <h2>Order Confirmation</h2>
        <p>Hi {{recipientName}},</p>
        <p>Thank you for your order! Your order #{{orderNumber}} has been confirmed.</p>
        <p>Order Total: {{orderTotal}}</p>
        <p>We'll send you updates as your order is processed.</p>
        <p>Best regards,<br>FUNKY FOX Team</p>
      `,
      text: `Order Confirmation\n\nHi {{recipientName}},\n\nThank you for your order! Your order #{{orderNumber}} has been confirmed.\nOrder Total: {{orderTotal}}\n\nWe'll send you updates as your order is processed.\n\nBest regards,\nFUNKY FOX Team`
    },
    newsletter: {
      html: `
        <h2>{{subject}}</h2>
        <p>Hi {{recipientName}},</p>
        <div>{{content}}</div>
        <p>Thanks for being a valued customer!</p>
        <p>Best regards,<br>FUNKY FOX Team</p>
      `,
      text: `{{subject}}\n\nHi {{recipientName}},\n\n{{content}}\n\nThanks for being a valued customer!\n\nBest regards,\nFUNKY FOX Team`
    },
    promotion: {
      html: `
        <h2>Special Offer Just For You!</h2>
        <p>Hi {{recipientName}},</p>
        <p>{{promoMessage}}</p>
        <p>Use code: <strong>{{promoCode}}</strong></p>
        <p>Valid until: {{expiryDate}}</p>
        <p>Shop now and save!</p>
        <p>Best regards,<br>FUNKY FOX Team</p>
      `,
      text: `Special Offer Just For You!\n\nHi {{recipientName}},\n\n{{promoMessage}}\n\nUse code: {{promoCode}}\nValid until: {{expiryDate}}\n\nShop now and save!\n\nBest regards,\nFUNKY FOX Team`
    }
  };
  
  // Get template content
  const templateContent = templates[template] || {
    html: data.htmlContent || `<p>{{content}}</p>`,
    text: data.textContent || `{{content}}`
  };
  
  return {
    html: replaceVariables(templateContent.html, data),
    text: replaceVariables(templateContent.text, data)
  };
}

/**
 * Validate email address
 */
function isValidEmail(email) {
  const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
  return emailRegex.test(email);
}

/**
 * Split array into chunks
 */
function chunkArray(array, chunkSize) {
  const chunks = [];
  for (let i = 0; i < array.length; i += chunkSize) {
    chunks.push(array.slice(i, i + chunkSize));
  }
  return chunks;
}