import axios from 'axios';
import dotenv from 'dotenv';
import FormData from 'form-data';
import fs from 'fs';
import path from 'path';

dotenv.config();

const WHATSAPP_API_URL = 'https://graph.facebook.com/v22.0/904676759405247/messages';
const WHATSAPP_TOKEN = process.env.WHATSAPP_TOKEN;

// WhatsApp API character limits
const WHATSAPP_MESSAGE_LIMIT = 4096;
const WHATSAPP_HEADER_LIMIT = 60;
const WHATSAPP_BODY_LIMIT = 1024;
const WHATSAPP_FOOTER_LIMIT = 60;

class WhatsAppService {
  
  // Helper function to trim text to WhatsApp limits
  trimText(text, maxLength = WHATSAPP_MESSAGE_LIMIT) {
    if (!text || typeof text !== 'string') {
      return text;
    }
    
    if (text.length <= maxLength) {
      return text;
    }
    
    // Log when trimming occurs for debugging
    console.log(`⚠️ Message trimmed from ${text.length} to ${maxLength} characters`);
    
    // Trim to limit minus 3 characters for "..."
    const trimmed = text.substring(0, maxLength - 3).trim();
    return trimmed + '...';
  }
  
  // Send a text message
  async sendTextMessage(to, message) {
    try {
      // Apply character limit
      const trimmedMessage = this.trimText(message, WHATSAPP_MESSAGE_LIMIT);
      
      const response = await axios.post(WHATSAPP_API_URL, {
        messaging_product: 'whatsapp',
        to: to,
        type: 'text',
        text: {
          body: trimmedMessage
        }
      }, {
        headers: {
          'Authorization': `Bearer ${WHATSAPP_TOKEN}`,
          'Content-Type': 'application/json'
        }
      });
      
      return response.data;
    } catch (error) {
      console.error('Error sending WhatsApp message:', error.response?.data || error.message);
      throw error;
    }
  }

  // Send interactive buttons
  async sendInteractiveButtons(to, headerText, bodyText, buttons) {
    try {
      // Apply character limits for different components
      const trimmedHeaderText = this.trimText(headerText, WHATSAPP_HEADER_LIMIT);
      const trimmedBodyText = this.trimText(bodyText, WHATSAPP_BODY_LIMIT);
      
      const response = await axios.post(WHATSAPP_API_URL, {
        messaging_product: 'whatsapp',
        to: to,
        type: 'interactive',
        interactive: {
          type: 'button',
          header: {
            type: 'text',
            text: trimmedHeaderText
          },
          body: {
            text: trimmedBodyText
          },
          action: {
            buttons: buttons
          }
        }
      }, {
        headers: {
          'Authorization': `Bearer ${WHATSAPP_TOKEN}`,
          'Content-Type': 'application/json'
        }
      });
      
      return response.data;
    } catch (error) {
      console.error('Error sending WhatsApp interactive buttons:', error.response?.data || error.message);
      throw error;
    }
  }

  // Send main menu
  async sendMainMenu(to, userName = 'there') {
    const buttons = [
      {
        type: 'reply',
        reply: {
          id: 'work_related',
          title: 'Work Related'
        }
      },
      {
        type: 'reply',
        reply: {
          id: 'casual_notes',
          title: 'Casual Notes'
        }
      },
      {
        type: 'reply',
        reply: {
          id: 'feature_suggestion',
          title: '💡 Feature Idea'
        }
      }
    ];

    return await this.sendInteractiveButtons(
      to,
      'Deun Daily Tracker',
      `Welcome back, ${userName}! How can I help you today?

💬 Send "bye" to end session`,
      buttons
    );
  }

  // Send work menu
  async sendWorkMenu(to, userName = 'there') {
    const buttons = [
      {
        type: 'reply',
        reply: {
          id: 'view_daily_updates',
          title: 'View Daily Updates'
        }
      },
      {
        type: 'reply',
        reply: {
          id: 'view_sprint_updates',
          title: 'View Sprint Updates'
        }
      },
      {
        type: 'reply',
        reply: {
          id: 'add_daily_update',
          title: 'Add Daily Update'
        }
      }
    ];

    return await this.sendInteractiveButtons(
      to,
      'Work Management',
      `Great choice, ${userName}! What would you like to do?`,
      buttons
    );
  }

  async sendUpdateTaskStatusMenu(to) {
    const buttons = [
      {
        type: 'reply',
        reply: {
          id: 'update_task_status',
          title: 'Update Task Status'
        }
      },
      {
        type: 'reply',
        reply: {
          id: 'copy_task_to_date',
          title: '📅 Move Task to Date'
        }
      },
      {
        type: 'reply',
        reply: {
          id: 'export_sprint_data',
          title: '📊 Export Sprint Data'
        }
      }
    ];

    return await this.sendInteractiveButtons(
      to,
      'Additional Options',
      'More task management features:',
      buttons
    );
  }

  // Send task type selection menu
  async sendTaskTypeMenu(to) {
    const buttons = [
      {
        type: 'reply',
        reply: {
          id: 'task_type_sprint',
          title: '🏃 Sprint Task'
        }
      },
      {
        type: 'reply',
        reply: {
          id: 'task_type_non_sprint',
          title: '📝 Non-Sprint Task'
        }
      }
    ];

    return await this.sendInteractiveButtons(
      to,
      'Task Type Selection',
      'What type of task would you like to create?\n\n🏃 *Sprint Task:* Part of a specific sprint\n📝 *Non-Sprint Task:* Independent task not tied to sprints',
      buttons
    );
  }

  // Send view options menu
  async sendViewOptionsMenu(to) {
    const buttons = [
      {
        type: 'reply',
        reply: {
          id: 'view_sprint_tasks',
          title: '🏃 Sprint Tasks'
        }
      },
      {
        type: 'reply',
        reply: {
          id: 'view_non_sprint_tasks',
          title: '📝 Non-Sprint Tasks'
        }
      },
      {
        type: 'reply',
        reply: {
          id: 'view_all_tasks',
          title: '📋 All Tasks'
        }
      }
    ];

    return await this.sendInteractiveButtons(
      to,
      'View Tasks Options',
      'What type of tasks would you like to view?',
      buttons
    );
  }

  // Send non-sprint view options
  async sendNonSprintViewOptions(to) {
    const buttons = [
      {
        type: 'reply',
        reply: {
          id: 'non_sprint_daily',
          title: '📅 Specific Date'
        }
      },
      {
        type: 'reply',
        reply: {
          id: 'non_sprint_range',
          title: '📊 Date Range'
        }
      }
    ];

    return await this.sendInteractiveButtons(
      to,
      'Non-Sprint Tasks View',
      'How would you like to view non-sprint tasks?\n\n📅 *Specific Date:* Tasks for one day\n📊 *Date Range:* Tasks for a period (e.g., last 2 weeks)',
      buttons
    );
  }

  // Send date selection options
  async sendDateSelectionMenu(to) {
    const today = new Date();
    const todayStr = today.toISOString().split('T')[0];

    const buttons = [
      {
        type: 'reply',
        reply: {
          id: `date_${todayStr}`,
          title: `📅 Today`
        }
      },
      {
        type: 'reply',
        reply: {
          id: 'date_custom',
          title: '📝 Custom Date'
        }
      }
    ];

    return await this.sendInteractiveButtons(
      to,
      'Select Date',
      `Choose date for which this task has to be added? 📅\n\n📅 *Today:* ${todayStr}\n📝 *Custom:* Enter any date (YYYY-MM-DD format)`,
      buttons
    );
  }

  // Send task status options (all in one menu)
  async sendTaskStatusMenu(to) {
    // First menu with most common statuses
    const buttons1 = [
      {
        type: 'reply',
        reply: {
          id: 'status_completed',
          title: '🟢 Completed'
        }
      },
      {
        type: 'reply',
        reply: {
          id: 'status_paused',
          title: '🟠 Paused'
        }
      },
      {
        type: 'reply',
        reply: {
          id: 'status_more_options',
          title: 'More Options ▶️'
        }
      },
    
    ];

    return await this.sendInteractiveButtons(
      to,
      'Update Status',
      'Select the current status of your task:',
      buttons1
    );
  }

  // Send additional task status options
  async sendMoreTaskStatusMenu(to) {
    const buttons = [
      {
        type: 'reply',
        reply: {
          id: 'status_not_started',
          title: '🔴 Not Started'
        }
      },
      {
        type: 'reply',
        reply: {
          id: 'status_in_progress',
          title: '🟡 In Progress'
        }
      },
    ];

    await this.sendInteractiveButtons(
      to,
      'More Status Options',
      'Additional status options:',
      buttons
    );

    // Send custom status option as text
    await this.sendTextMessage(to, 'Or type a *custom status* if none of these fit your needs.');
  }

  // Send task creation success options
  async sendTaskCreatedOptions(to) {
    const buttons = [
      {
        type: 'reply',
        reply: {
          id: 'update_created_task_status',
          title: '🔄 Update Task Status'
        }
      },
      {
        type: 'reply',
        reply: {
          id: 'add_another_task',
          title: '➕ Add Another Task'
        }
      },
      {
        type: 'reply',
        reply: {
          id: 'back_to_main_menu',
          title: '🏠 Main Menu'
        }
      }
    ];

    return await this.sendInteractiveButtons(
      to,
      'Task Created Successfully! 🎉',
      'What would you like to do next?',
      buttons
    );
  }

  // Send document file
  async sendDocument(to, filePath, filename, caption = '') {
    try {
      // Check file exists and size
      const stats = fs.statSync(filePath);
      if (stats.size > 16 * 1024 * 1024) { // 16MB limit
        throw new Error('File too large (>16MB)');
      }

      // First upload the media
      const mediaId = await this.uploadMedia(filePath);
      
      // Apply character limit to caption
      const trimmedCaption = this.trimText(caption, WHATSAPP_MESSAGE_LIMIT);
      
      // Then send it as a document
      const response = await axios.post(WHATSAPP_API_URL, {
        messaging_product: 'whatsapp',
        to: to,
        type: 'document',
        document: {
          id: mediaId,
          filename: filename,
          caption: trimmedCaption
        }
      }, {
        headers: {
          'Authorization': `Bearer ${WHATSAPP_TOKEN}`,
          'Content-Type': 'application/json'
        }
      });
      
      return response.data;
    } catch (error) {
      console.error('Error sending document:', error.response?.data || error.message);
      throw error;
    }
  }

  // Upload media to WhatsApp
  async uploadMedia(filePath) {
    try {
      const formData = new FormData();
      formData.append('messaging_product', 'whatsapp');
      formData.append('file', fs.createReadStream(filePath), {
        filename: path.basename(filePath),
        contentType: this.getFileType(filePath)
      });
      
      const response = await axios.post(
        `https://graph.facebook.com/v22.0/904676759405247/media`,
        formData,
        {
          headers: {
            'Authorization': `Bearer ${WHATSAPP_TOKEN}`,
            ...formData.getHeaders()
          },
          maxContentLength: Infinity,
          maxBodyLength: Infinity
        }
      );
      
      return response.data.id;
    } catch (error) {
      console.error('Error uploading media:', error.response?.data || error.message);
      throw error;
    }
  }

  // Get file type from file path
  getFileType(filePath) {
    const extension = filePath.split('.').pop().toLowerCase();
    switch (extension) {
      case 'pdf':
        return 'application/pdf';
      case 'csv':
        return 'text/plain'; // WhatsApp doesn't accept text/csv, use text/plain instead
      case 'txt':
        return 'text/plain';
      default:
        return 'application/octet-stream';
    }
  }

  // Send copy date selection menu
  async sendCopyDateSelectionMenu(phoneNumber) {
    const today = new Date();
    const yesterday = new Date(today);
    yesterday.setDate(yesterday.getDate() - 1);
    const weekAgo = new Date(today);
    weekAgo.setDate(weekAgo.getDate() - 7);
    
    const formatDate = (date) => date.toISOString().split('T')[0];
    
    const interactiveMessage = {
      type: 'interactive',
      interactive: {
        type: 'button',
        body: {
          text: '📅 Select the date to copy tasks FROM:'
        },
        action: {
          buttons: [
            {
              type: 'reply',
              reply: {
                id: `copy_date_${formatDate(yesterday)}`,
                title: `Yesterday (${formatDate(yesterday)})`
              }
            },
            {
              type: 'reply',
              reply: {
                id: `copy_date_${formatDate(weekAgo)}`,
                title: `Week ago (${formatDate(weekAgo)})`
              }
            },
            {
              type: 'reply',
              reply: {
                id: 'copy_date_custom',
                title: 'Custom Date'
              }
            }
          ]
        }
      }
    };
    
    return this.sendMessage(phoneNumber, interactiveMessage);
  }

  // Generic send message method for different message types
  async sendMessage(to, message) {
    try {
      let payload = {
        messaging_product: 'whatsapp',
        to: to,
        ...message
      };

      // Apply character limits based on message type
      if (message.type === 'text' && message.text && message.text.body) {
        payload.text.body = this.trimText(message.text.body, WHATSAPP_MESSAGE_LIMIT);
      } else if (message.type === 'interactive' && message.interactive) {
        if (message.interactive.header && message.interactive.header.text) {
          payload.interactive.header.text = this.trimText(message.interactive.header.text, WHATSAPP_HEADER_LIMIT);
        }
        if (message.interactive.body && message.interactive.body.text) {
          payload.interactive.body.text = this.trimText(message.interactive.body.text, WHATSAPP_BODY_LIMIT);
        }
        if (message.interactive.footer && message.interactive.footer.text) {
          payload.interactive.footer.text = this.trimText(message.interactive.footer.text, WHATSAPP_FOOTER_LIMIT);
        }
      }

      const response = await axios.post(WHATSAPP_API_URL, payload, {
        headers: {
          'Authorization': `Bearer ${WHATSAPP_TOKEN}`,
          'Content-Type': 'application/json'
        }
      });
      
      return response.data;
    } catch (error) {
      console.error('Error sending WhatsApp message:', error.response?.data || error.message);
      throw error;
    }
  }

  // Utility function to validate message lengths (for testing/development)
  validateMessageLengths(text, type = 'text') {
    if (!text || typeof text !== 'string') {
      return { valid: true, message: 'Valid (empty or non-string)' };
    }
    
    let limit;
    let typeName;
    
    switch (type) {
      case 'header':
        limit = WHATSAPP_HEADER_LIMIT;
        typeName = 'Header';
        break;
      case 'body':
        limit = WHATSAPP_BODY_LIMIT;
        typeName = 'Interactive Body';
        break;
      case 'footer':
        limit = WHATSAPP_FOOTER_LIMIT;
        typeName = 'Footer';
        break;
      default:
        limit = WHATSAPP_MESSAGE_LIMIT;
        typeName = 'Text Message';
    }
    
    const textLength = text.length;
    const valid = textLength <= limit;
    
    return {
      valid,
      message: `${typeName}: ${textLength}/${limit} characters${!valid ? ' (EXCEEDS LIMIT - will be trimmed)' : ''}`,
      textLength,
      limit,
      type
    };
  }
}

export default new WhatsAppService();