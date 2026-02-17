import whatsappService from '../services/whatsappService.js';
import taskService from '../services/taskService.js';
import userService from '../services/userService.js';
import fileService from '../services/fileService.js';
import noteService from '../services/noteService.js';

// User conversation states
const userStates = new Map();

class WebhookController {
  
  // GET webhook for verification
  async verifyWebhook(req, res) {
    const mode = req.query['hub.mode'];
    const token = req.query['hub.verify_token'];
    const challenge = req.query['hub.challenge'];

    if (mode && token) {
      if (mode === 'subscribe' && token === process.env.VERIFY_TOKEN) {
        console.log('Webhook verified');
        res.status(200).send(challenge);
      } else {
        res.sendStatus(403);
      }
    } else {
      res.sendStatus(400);
    }
  }

  // POST webhook to receive messages
  async handleWebhook(req, res) {
    try {
      const body = req.body;

      if (body.object) {
        for (const entry of body.entry || []) {
          for (const change of entry.changes || []) {
            if (change.field === 'messages') {
              const messages = change.value.messages;
              for (const message of messages || []) {
                // Only process actual incoming messages from users, not status updates
                if (message.type && ['text', 'interactive', 'image', 'document', 'audio', 'video'].includes(message.type)) {
                  await this.processMessage(message, change.value);
                }
              }
            }
          }
        }

        res.status(200).send('EVENT_RECEIVED');
      } else {
        res.sendStatus(404);
      }
    } catch (error) {
      console.error('Error handling webhook:', error);
      res.sendStatus(500);
    }
  }

  // Process incoming message
  async processMessage(message, value) {
    try {
      const from = message.from;
      const messageType = message.type;

      // Check for maintenance mode in production
      if (false) {
        await whatsappService.sendTextMessage(from, 
          '🚧 **System Maintenance** 🚧\n\n' +
          'We are currently performing system maintenance and updates.\n\n' +
          '⏰ **Expected Resolution:** Soon\n' +
          '📧 **For urgent matters:** Contact support: support@deun.in\n\n' +
          'Thank you for your patience! 🙏'
        );
        return;
      }

      // Ensure user exists in database
      const user = await userService.createOrGetUser(from);

      let messageText = '';
      let buttonReply = '';

      // Extract message content based on type
      if (messageType === 'text') {
        messageText = message.text.body.trim();
      } else if (messageType === 'interactive') {
        if (message.interactive.type === 'button_reply') {
          buttonReply = message.interactive.button_reply.id;
        }
      }

      // Check if user is new (no name set) and not currently in name collection flow
      const isNewUser = await userService.isNewUser(from);
      const currentState = userStates.get(from) || { step: 'main_menu' };
      
      if (isNewUser && currentState.step !== 'waiting_name') {
        await whatsappService.sendTextMessage(from, 
          '🙏 Welcome to Deun Daily Tracker!\n\n' +
          'I\'m here to help you manage your daily tasks and sprints efficiently.\n\n' +
          '📝 To get started, could you please tell me your name?'
        );
        userStates.set(from, { step: 'waiting_name' });
        return;
      }

      // Check for exit commands
      if (messageText && (messageText.toLowerCase() === 'stop' || messageText.toLowerCase() === 'bye')) {
        await whatsappService.sendTextMessage(from, 
          '👋 Goodbye! Thank you for using Deun Daily Tracker.\n\n' +
          '🌟 Your tasks and notes are safely saved.\n' +
          '💬 Send "hi" anytime to start a new session!\n\n' +
          '✨ Have a productive day!'
        );
        userStates.delete(from); // Clear user state to end session
        return;
      }

      // Process based on current state and input
      await this.handleUserFlow(from, messageText, buttonReply, currentState, user);

    } catch (error) {
      console.error('Error processing message:', error);
      await whatsappService.sendTextMessage(from, '😔 Oops! Something went wrong. Please try again or return to the main menu.');
    }
  }

  // Handle user conversation flow
  async handleUserFlow(from, messageText, buttonReply, currentState, user) {
    const { step, data = {} } = currentState;
    const userName = user?.name || 'there';

    try {
      switch (step) {
        case 'waiting_name':
          await this.handleNameInput(from, messageText);
          break;

        case 'main_menu':
          if (buttonReply === 'work_related') {
            await whatsappService.sendWorkMenu(from, userName);
            await whatsappService.sendUpdateTaskStatusMenu(from);
            userStates.set(from, { step: 'work_menu' });
          } else if (buttonReply === 'casual_notes') {
            await this.sendNotesMenu(from, userName);
            userStates.set(from, { step: 'notes_menu' });
          } else if (buttonReply === 'feature_suggestion') {
            await whatsappService.sendTextMessage(from, 
              `💡 Share Your Feature Ideas!\n\n` +
              `We'd love to hear your suggestions for improving the bot! 🚀\n\n` +
              `*What features would you like to see?*\n` +
              `• New functionality\n` +
              `• UI improvements\n` +
              `• Workflow enhancements\n` +
              `• Any other ideas\n\n` +
              `✨ Just describe your idea and we'll consider it for future updates!`
            );
            userStates.set(from, { step: 'waiting_feature_idea' });
          } else {
            await whatsappService.sendMainMenu(from, userName);
          }
          break;

        case 'notes_menu':
          await this.handleNotesMenuSelection(from, buttonReply, userName);
          break;

        case 'waiting_notes_view_selection':
          await this.handleNotesViewSelection(from, buttonReply, userName);
          break;

        case 'waiting_note_content':
          await this.handleNoteContent(from, messageText);
          break;

        case 'waiting_date_for_notes_view':
          if (buttonReply.startsWith('view_date_')) {
            await this.handleDateForNotesView(from, buttonReply);
          } else {
            await this.handleDateForNotesView(from, messageText);
          }
          break;

        case 'waiting_notes_date_range_start':
          await this.handleNotesDateRangeStart(from, messageText);
          break;

        case 'waiting_notes_date_range_end':
          await this.handleNotesDateRangeEnd(from, messageText);
          break;

        case 'work_menu':
          await this.handleWorkMenuSelection(from, buttonReply);
          break;

        case 'waiting_task_type':
          if (buttonReply.startsWith('task_type_')) {
            await this.handleTaskTypeSelection(from, buttonReply);
          }
          break;

        case 'waiting_view_options':
          if (buttonReply.startsWith('view_')) {
            await this.handleViewOptionsSelection(from, buttonReply);
          }
          break;

        case 'waiting_non_sprint_view':
          if (buttonReply.startsWith('non_sprint_')) {
            await this.handleNonSprintViewSelection(from, buttonReply);
          }
          break;

        case 'waiting_date_range_start':
          await this.handleDateRangeStart(from, messageText);
          break;

        case 'waiting_date_range_end':
          await this.handleDateRangeEnd(from, messageText);
          break;

        case 'waiting_move_task_selection':
          if (buttonReply.startsWith('copy_task_') || buttonReply === 'search_task_move' || buttonReply.startsWith('page_move_')) {
            await this.handleMoveTaskSelection(from, buttonReply);
          } else {
            await this.handleMoveTaskSearch(from, messageText);
          }
          break;

        case 'waiting_move_target_date':
          await this.handleMoveTargetDate(from, messageText);
          break;

        case 'waiting_date_for_copy':
          if (buttonReply.startsWith('copy_date_')) {
            await this.handleCopyDateSelection(from, buttonReply);
          } else {
            await this.handleCopyDateSelection(from, messageText);
          }
          break;

        case 'waiting_date_for_daily_updates':
          if (buttonReply.startsWith('view_date_')) {
            await this.handleDateForDailyUpdates(from, buttonReply);
          } else {
            await this.handleDateForDailyUpdates(from, messageText);
          }
          break;

        case 'waiting_sprint_for_updates':
          await this.handleSprintForUpdates(from, messageText);
          break;

        case 'waiting_sprint_for_add':
          await this.handleSprintForAdd(from, messageText);
          break;

        case 'waiting_date_for_add':
          if (buttonReply.startsWith('date_')) {
            await this.handleDateSelection(from, buttonReply);
          } else {
            await this.handleDateForAdd(from, messageText);
          }
          break;

        case 'waiting_custom_date_for_add':
          await this.handleDateForAdd(from, messageText);
          break;

        case 'waiting_task_name':
          await this.handleTaskName(from, messageText);
          break;

        case 'waiting_task_id':
          await this.handleTaskId(from, messageText);
          break;

        case 'waiting_task_search':
          await this.handleTaskSearch(from, messageText);
          break;

        case 'waiting_move_task_search':
          await this.handleMoveTaskSearch(from, messageText);
          break;

        case 'waiting_date_for_task_update':
          if (buttonReply.startsWith('update_date_')) {
            await this.handleDateForTaskUpdate(from, buttonReply);
          } else {
            await this.handleDateForTaskUpdate(from, messageText);
          }
          break;

        case 'waiting_task_selection':
          if (buttonReply.startsWith('select_task_') || buttonReply === 'search_by_id' || buttonReply.startsWith('page_')) {
            await this.handleTaskSelection(from, buttonReply);
          } else {
            await this.handleTaskSearch(from, messageText);
          }
          break;

        case 'waiting_date_for_task_update':
          if (buttonReply.startsWith('update_date_')) {
            await this.handleDateForTaskUpdate(from, buttonReply);
          } else {
            await this.handleDateForTaskUpdate(from, messageText);
          }
          break;

        case 'waiting_task_selection':
          if (buttonReply.startsWith('select_task_') || buttonReply === 'search_by_id' || buttonReply.startsWith('page_')) {
            await this.handleTaskSelection(from, buttonReply);
          } else {
            await this.handleTaskSearch(from, messageText);
          }
          break;

        case 'waiting_new_status':
          if (buttonReply.startsWith('status_')) {
            await this.handleStatusSelection(from, buttonReply);
          } else {
            await this.handleNewStatus(from, messageText);
          }
          break;

        case 'waiting_status_more_options':
          if (buttonReply.startsWith('status_')) {
            await this.handleStatusSelection(from, buttonReply);
          } else {
            await this.handleNewStatus(from, messageText);
          }
          break;

        case 'task_created_options':
          await this.handleTaskCreatedOptions(from, buttonReply);
          break;

        case 'waiting_custom_status':
          await this.handleNewStatus(from, messageText);
          break;

        case 'waiting_task_remarks':
          await this.handleTaskRemarks(from, messageText);
          break;

        case 'waiting_status_remarks':
          await this.handleStatusRemarks(from, messageText);
          break;

        case 'waiting_sprint_for_export':
          if (buttonReply.startsWith('export_sprint_') || buttonReply === 'export_custom_sprint' || buttonReply.startsWith('export_page_')) {
            await this.handleSprintSelectionForExport(from, buttonReply);
          } else {
            await this.handleSprintForExport(from, messageText);
          }
          break;

        case 'waiting_feature_idea':
          await this.handleFeatureIdea(from, messageText);
          break;

        default:
          await whatsappService.sendMainMenu(from, userName);
          userStates.set(from, { step: 'main_menu' });
          break;
      }
    } catch (error) {
      console.error('Error in user flow:', error);
      await whatsappService.sendTextMessage(from, `😔 Oops! An error occurred, ${userName}. Let me take you back to the main menu.`);
      await whatsappService.sendMainMenu(from, userName);
      userStates.set(from, { step: 'main_menu' });
    }
  }

  // Handle name input from new users
  async handleNameInput(from, nameText) {
    // Check for exit commands
    if (nameText && (nameText.toLowerCase() === 'stop' || nameText.toLowerCase() === 'bye')) {
      await whatsappService.sendTextMessage(from, 
        '👋 Goodbye! Feel free to return anytime.\n\n' +
        '💬 Send "hi" to start fresh!\n\n' +
        '✨ Have a great day!'
      );
      userStates.delete(from);
      return;
    }

    if (!nameText || nameText.length < 2) {
      await whatsappService.sendTextMessage(from, 
        '⚠️ Please enter a valid name with at least 2 characters.\n\n' +
        '📝 What should I call you?'
      );
      return;
    }

    try {
      // Update user name in database
      await userService.updateUserName(from, nameText);
      
      await whatsappService.sendTextMessage(from, 
        `🎉 Nice to meet you, ${nameText}!\n\n` +
        '🚀 Welcome to Deun Daily Tracker! I\'ll help you manage your tasks and sprints efficiently.\n\n' +
        'Let\'s get started! 👇'
      );
      
      // Send main menu
      await whatsappService.sendMainMenu(from, nameText);
      userStates.set(from, { step: 'main_menu' });
      
    } catch (error) {
      console.error('Error saving user name:', error);
      await whatsappService.sendTextMessage(from, 
        '❌ Sorry, there was an error saving your name. Please try again.\n\n' +
        '📝 What should I call you?'
      );
    }
  }

  // Handle work menu selections
  async handleWorkMenuSelection(from, buttonReply) {
    // Get user info for personalized messages
    const user = await userService.getUserByPhoneNumber(from);
    const userName = user?.name || 'there';

    switch (buttonReply) {
      case 'view_daily_updates':
        await whatsappService.sendViewOptionsMenu(from);
        userStates.set(from, { step: 'waiting_view_options', data: { viewType: 'daily' } });
        break;

      case 'view_sprint_updates':
        await whatsappService.sendTextMessage(from, `Let's check your sprint updates, ${userName}! 🔢\n\nPlease enter the sprint number:\n\n*Example:* 1, 2, 3, etc.`);
        userStates.set(from, { step: 'waiting_sprint_for_updates' });
        break;

      case 'add_daily_update':
        await whatsappService.sendTaskTypeMenu(from);
        userStates.set(from, { step: 'waiting_task_type' });
        break;

      case 'update_task_status':
        await whatsappService.sendTextMessage(from, `Let's update a task status, ${userName}! 🔄\n\nFirst, which date do you want to check tasks for?`);
        await this.sendDateSelectionForTaskUpdate(from);
        break;

      case 'copy_task_to_date':
        await whatsappService.sendTextMessage(from, `Let's move a task to another date, ${userName}! 📅\n\nFirst, which date do you want to select a task from?`);
        await this.sendDateSelectionForCopy(from);
        break;

      case 'export_sprint_data':
        await whatsappService.sendTextMessage(from, `Let's export your sprint data, ${userName}! 📊\n\n🔍 Finding available sprints...`);
        await this.sendSprintSelectionMenu(from);
        break;

      default:
        await whatsappService.sendMainMenu(from, userName);
        userStates.set(from, { step: 'main_menu' });
        break;
    }
  }

  // Handle date input for daily updates
  async handleDateForDailyUpdates(from, dateText) {
    const currentState = userStates.get(from);
    
    // Handle button replies
    if (typeof dateText === 'string' && dateText.startsWith('view_date_')) {
      if (dateText === 'view_date_custom') {
        await whatsappService.sendTextMessage(from, 'Please enter the date in the format: *YYYY-MM-DD*\n\n📅 *Examples:*\n• 2026-02-15\n• 2026-03-01');
        return;
      }
      
      // Extract date from button reply
      const selectedDate = dateText.replace('view_date_', '');
      const viewType = currentState.data?.type || 'all';
      
      let tasks = [];
      let title = '';
      
      if (viewType === 'sprint') {
        tasks = await taskService.getTasksByPhoneAndDate(from, selectedDate);
        tasks = tasks.filter(task => task.task_type === 'sprint');
        title = 'Sprint Tasks';
      } else if (viewType === 'non-sprint') {
        tasks = await taskService.getNonSprintTasksByPhoneAndDate(from, selectedDate);
        title = 'Non-Sprint Tasks';
      } else {
        tasks = await taskService.getAllTasksByPhoneAndDate(from, selectedDate);
        title = 'All Tasks';
      }
      
      const formattedTasks = taskService.formatTasksForDisplay(tasks);
      
      await whatsappService.sendTextMessage(from, `*${title} for ${selectedDate}:*\n\n${formattedTasks}`);
      await whatsappService.sendMainMenu(from);
      userStates.set(from, { step: 'main_menu' });
      return;
    }
    
    // Handle text input
    const dateRegex = /^\d{4}-\d{2}-\d{2}$/;
    
    if (!dateRegex.test(dateText)) {
      await whatsappService.sendTextMessage(from, 'Invalid date format. Please enter date in YYYY-MM-DD format:');
      return;
    }

    const viewType = currentState.data?.type || 'all';
    let tasks = [];
    let title = '';
    
    if (viewType === 'sprint') {
      tasks = await taskService.getTasksByPhoneAndDate(from, dateText);
      tasks = tasks.filter(task => task.task_type === 'sprint');
      title = 'Sprint Tasks';
    } else if (viewType === 'non-sprint') {
      tasks = await taskService.getNonSprintTasksByPhoneAndDate(from, dateText);
      title = 'Non-Sprint Tasks';
    } else {
      tasks = await taskService.getAllTasksByPhoneAndDate(from, dateText);
      title = 'All Tasks';
    }
    
    const formattedTasks = taskService.formatTasksForDisplay(tasks);
    
    await whatsappService.sendTextMessage(from, `📅 *${title} for ${dateText}*\n\n${formattedTasks}`);
    await whatsappService.sendMainMenu(from);
    userStates.set(from, { step: 'main_menu' });
  }

  // Handle sprint input for updates
  async handleSprintForUpdates(from, sprintText) {
    const sprintNumber = parseInt(sprintText);
    
    if (isNaN(sprintNumber)) {
      await whatsappService.sendTextMessage(from, '⚠️ Invalid sprint number!\n\nPlease enter a valid number:\n\n*Examples:* 1, 2, 3, etc.');
      return;
    }

    const tasks = await taskService.getTasksByPhoneAndSprint(from, sprintNumber);
    const formattedTasks = taskService.formatTasksForDisplay(tasks);
    
    await whatsappService.sendTextMessage(from, `🏃‍♂️ *Sprint ${sprintNumber} Tasks*\n\n${formattedTasks}`);
    await whatsappService.sendMainMenu(from);
    userStates.set(from, { step: 'main_menu' });
  }

  // Handle sprint input for adding task
  async handleSprintForAdd(from, sprintText) {
    const sprintNumber = parseInt(sprintText);
    
    if (isNaN(sprintNumber)) {
      await whatsappService.sendTextMessage(from, '⚠️ Invalid sprint number!\n\nPlease enter a valid number:\n\n*Examples:* 1, 2, 3, etc.');
      return;
    }

    const currentState = userStates.get(from);
    const taskType = currentState.data?.taskType || 'sprint';

    await whatsappService.sendDateSelectionMenu(from);
    userStates.set(from, { 
      step: 'waiting_date_for_add', 
      data: { sprintNumber, taskType } 
    });
  }

  // Handle date selection for adding task
  async handleDateSelection(from, buttonReply) {
    const currentState = userStates.get(from);
    
    if (buttonReply === 'date_custom') {
      await whatsappService.sendTextMessage(from, 'Please enter the date in the format: *YYYY-MM-DD*\n\n📅 *Examples:*\n• 2026-02-15\n• 2026-03-01');
      userStates.set(from, { 
        step: 'waiting_custom_date_for_add', 
        data: currentState.data 
      });
      return;
    }
    
    // Extract date from button reply (format: date_YYYY-MM-DD)
    const selectedDate = buttonReply.replace('date_', '');
    
    await whatsappService.sendTextMessage(from, 'Great! Now please enter the task name 📝\n\n*Example:* "Fix login bug" or "Update user interface"');
    userStates.set(from, { 
      step: 'waiting_task_name', 
      data: { ...currentState.data, taskDate: selectedDate } 
    });
  }

  // Handle copy date selection
  async handleCopyDateSelection(from, input) {
    let selectedDate;
    
    if (input.startsWith('copy_date_')) {
      if (input === 'copy_date_custom') {
        await whatsappService.sendTextMessage(from, 'Please enter the date in the format: *YYYY-MM-DD*\n\n📅 *Examples:*\n• 2026-02-15\n• 2026-03-01');
        return;
      }
      selectedDate = input.replace('copy_date_', '');
    } else {
      // Custom date input
      const dateRegex = /^\d{4}-\d{2}-\d{2}$/;
      if (!dateRegex.test(input)) {
        await whatsappService.sendTextMessage(from, '⚠️ Invalid date format!\n\nPlease enter date in YYYY-MM-DD format:\n\n*Examples:* 2026-02-15, 2026-03-01');
        return;
      }
      selectedDate = input;
    }
    
    // Get tasks for the selected date
    const tasks = await taskService.getAllTasksByPhoneAndDate(from, selectedDate);
    
    if (tasks.length === 0) {
      await whatsappService.sendTextMessage(from, `📋 No tasks found for ${selectedDate}\n\nWould you like to:\n• Try a different date\n• Send "hi" to return to main menu`);
      userStates.set(from, { step: 'main_menu' });
      return;
    }
    
    // Show available tasks for moving
    await this.sendMoveTaskSelectionMenu(from, tasks, selectedDate, 0);
  }

  // Send date selection for viewing tasks
  async sendDateSelectionForView(from, type) {
    const today = new Date();
    const todayStr = today.toISOString().split('T')[0];
    
    const yesterday = new Date(today);
    yesterday.setDate(today.getDate() - 1);
    const yesterdayStr = yesterday.toISOString().split('T')[0];

    const buttons = [
      {
        type: 'reply',
        reply: {
          id: `view_date_${todayStr}`,
          title: `📅 Today`
        }
      },
      {
        type: 'reply',
        reply: {
          id: `view_date_${yesterdayStr}`,
          title: `📆 Yesterday`
        }
      },
      {
        type: 'reply',
        reply: {
          id: 'view_date_custom',
          title: '📝 Custom Date'
        }
      }
    ];

    await whatsappService.sendInteractiveButtons(
      from,
      'View Daily Tasks 📅',
      `Which date would you like to check?\n\n📅 *Today:* ${todayStr}\n📆 *Yesterday:* ${yesterdayStr}\n📝 *Custom:* Enter any date (YYYY-MM-DD format)`,
      buttons
    );
    
    userStates.set(from, { step: 'waiting_date_for_daily_updates', data: { type } });
  }

  // Handle date input for adding task
  async handleDateForAdd(from, dateText) {
    const dateRegex = /^\d{4}-\d{2}-\d{2}$/;
    
    if (!dateRegex.test(dateText)) {
      await whatsappService.sendTextMessage(from, '⚠️ Invalid date format!\n\nPlease enter the date as: *YYYY-MM-DD*\n\n📅 *Examples:*\n• 2026-02-15\n• 2026-03-01');
      return;
    }

    const currentState = userStates.get(from);
    await whatsappService.sendTextMessage(from, 'Great! Now please enter the task name 📝\n\n*Example:* "Fix login bug" or "Update user interface"');
    userStates.set(from, { 
      step: 'waiting_task_name', 
      data: { ...currentState.data, taskDate: dateText } 
    });
  }

  // Handle task name input
  async handleTaskName(from, taskName) {
    if (!taskName || taskName.length < 3) {
      await whatsappService.sendTextMessage(from, '⚠️ Task name too short!\n\nPlease enter a task name with at least 3 characters:\n\n*Examples:*\n• "Fix login bug"\n• "Update dashboard"\n• "Code review"');
      return;
    }

    const currentState = userStates.get(from);
    await whatsappService.sendTextMessage(from, 'Perfect! Now please enter a unique Task ID 🏷️\n\n*Examples:*\n• TASK-001\n• BUG-123\n• FEATURE-456');
    userStates.set(from, { 
      step: 'waiting_task_id', 
      data: { ...currentState.data, taskName } 
    });
  }

  // Handle task ID input
  async handleTaskId(from, taskId) {
    if (!taskId || taskId.length < 2) {
      await whatsappService.sendTextMessage(from, '⚠️ Task ID too short!\n\nPlease enter a Task ID with at least 2 characters:\n\n*Examples:*\n• T1, T2, T3\n• TASK-001\n• BUG-123');
      return;
    }

    // Check if task ID already exists
    const exists = await taskService.taskIdExists(taskId);
    if (exists) {
      await whatsappService.sendTextMessage(from, '⚠️ This Task ID already exists!\n\nPlease enter a different Task ID:\n\n*Try:*\n• Adding numbers: TASK-002\n• Different prefix: BUG-001\n• Unique identifier: MyTask-123');
      return;
    }

    const currentState = userStates.get(from);
    
    // Ask for optional remarks before creating task
    await whatsappService.sendTextMessage(from, 
      '📝 Would you like to add any remarks/notes for this task? (Optional)\n\n' +
      '💡 *Examples:*\n' +
      '• "Waiting for client approval"\n' +
      '• "High priority item"\n' +
      '• "Blocked by dependency"\n\n' +
      '✅ Type remarks or send "skip" to continue without remarks.'
    );
    
    userStates.set(from, { 
      step: 'waiting_task_remarks', 
      data: { ...currentState.data, taskId } 
    });
  }

  // Handle task search for status update
  async handleTaskSearch(from, searchText) {
    if (!searchText || searchText.length < 2) {
      await whatsappService.sendTextMessage(from, '⚠️ Search term too short!\n\nPlease enter at least 2 characters:\n\n*Examples:*\n• TASK-123\n• "Bug fix"\n• T1');
      return;
    }

    const tasks = await taskService.getTaskByIdOrName(from, searchText);
    
    if (tasks.length === 0) {
      await whatsappService.sendTextMessage(from, '🔍 No tasks found!\n\nTry searching with:\n• Task ID (e.g., TASK-123)\n• Part of task name\n• Different keywords\n\nOr try again with a different search term:');
      return;
    }

    if (tasks.length === 1) {
      const task = tasks[0];
      await whatsappService.sendTextMessage(from, 
        `🎯 *Task Found!*\n\n` +
        `🏷️ *ID:* ${task.task_id}\n` +
        `📝 *Name:* ${task.task_name}\n` +
        `🟡 *Current Status:* ${task.status}\n\n` +
        `Please select the new status:`
      );
      
      userStates.set(from, { 
        step: 'waiting_new_status', 
        data: { selectedTask: task } 
      });
      
      await whatsappService.sendTaskStatusMenu(from);
    } else {
      let message = '🔍 *Multiple tasks found:*\n\n';
      tasks.forEach((task, index) => {
        message += `${index + 1}. ${task.task_id} - ${task.task_name} (${task.status})\n`;
      });
      message += '\n🔎 Please be more specific with your search:';
      
      await whatsappService.sendTextMessage(from, message);
    }
  }

  // Handle task search for moving tasks
  async handleMoveTaskSearch(from, searchText) {
    if (!searchText || searchText.length < 2) {
      await whatsappService.sendTextMessage(from, '⚠️ Search term too short!\n\nPlease enter at least 2 characters:\n\n*Examples:*\n• TASK-123\n• "Bug fix"\n• T1');
      return;
    }

    const tasks = await taskService.getTaskByIdOrName(from, searchText);
    
    if (tasks.length === 0) {
      await whatsappService.sendTextMessage(from, '🔍 No tasks found!\n\nTry searching with:\n• Task ID (e.g., TASK-123)\n• Part of task name\n• Different keywords\n\nOr try again with a different search term:');
      userStates.set(from, { step: 'waiting_move_task_search' });
      return;
    }

    if (tasks.length === 1) {
      const task = tasks[0];
      await whatsappService.sendTextMessage(from, 
        `📅 Selected Task to Move:\n\n` +
        `🏷️ *Task ID:* ${task.task_id}\n` +
        `📝 *Name:* ${task.task_name}\n` +
        `🔄 *Status:* ${task.status}\n` +
        `📅 *Current Date:* ${task.task_date}\n\n` +
        `Please enter the new date (YYYY-MM-DD):\n\n` +
        `*Examples:*\n` +
        `• ${new Date(Date.now() + 24*60*60*1000).toISOString().split('T')[0]} (Tomorrow)\n` +
        `• 2026-02-20 (Specific date)\n\n` +
        `💡 The task will be moved to this date and history will be tracked.`
      );
      
      userStates.set(from, { 
        step: 'waiting_move_target_date', 
        data: { taskToMove: task } 
      });
    } else {
      // Show multiple tasks for selection - reuse the selection menu
      await this.sendMoveTaskSelectionMenu(from, tasks, 'search results');
    }
  }

  // Handle new status input
  async handleNewStatus(from, newStatus) {
    if (!newStatus || newStatus.length < 2) {
      await whatsappService.sendTextMessage(from, '⚠️ Status too short!\n\nPlease enter a status with at least 2 characters:\n\n*Examples:*\n• "In Progress"\n• "Done"\n• "Testing"');
      return;
    }

    const currentState = userStates.get(from);
    const { selectedTask } = currentState.data;
    
    // Ask for optional remarks before updating status
    await whatsappService.sendTextMessage(from, 
      '📝 Would you like to add any remarks/notes about this status update? (Optional)\n\n' +
      '💡 *Examples:*\n' +
      '• "Completed ahead of schedule"\n' +
      '• "Need additional resources"\n' +
      '• "Facing technical challenges"\n\n' +
      '✅ Type remarks or send "skip" to continue without remarks.'
    );
    
    userStates.set(from, { 
      step: 'waiting_status_remarks', 
      data: { 
        ...currentState.data, 
        newStatus, 
        selectedTask 
      } 
    });
  }

  // Handle status selection from buttons
  async handleStatusSelection(from, buttonReply) {
    const statusMap = {
      'status_not_started': 'Not Started',
      'status_in_progress': 'In Progress',
      'status_paused': 'Paused',
      'status_in_review': 'In Review',
      'status_completed': 'Completed'
    };

    if (buttonReply === 'status_more_options') {
      await whatsappService.sendMoreTaskStatusMenu(from);
      userStates.set(from, { 
        step: 'waiting_status_more_options', 
        data: userStates.get(from).data 
      });
      return;
    }

    if (buttonReply === 'status_custom') {
      await whatsappService.sendTextMessage(from, 'Please enter your custom status ✏️\n\n*Examples:*\n• "Under Review"\n• "Testing Phase"\n• "Waiting for Approval"');
      const currentState = userStates.get(from);
      userStates.set(from, { 
        step: 'waiting_custom_status', 
        data: currentState.data 
      });
      return;
    }

    const newStatus = statusMap[buttonReply];
    if (newStatus) {
      await this.handleNewStatus(from, newStatus);
    } else {
      await whatsappService.sendTextMessage(from, '⚠️ Invalid selection! Please choose from the available options or try again.');
    }
  }

  // Handle task created options
  async handleTaskCreatedOptions(from, buttonReply) {
    const currentState = userStates.get(from);
    const { createdTask } = currentState.data;
    
    // Get user info for personalized messages
    const user = await userService.getUserByPhoneNumber(from);
    const userName = user?.name || 'there';

    switch (buttonReply) {
      case 'update_created_task_status':
        await whatsappService.sendTextMessage(from, 
          `🔄 *Update Status for Your New Task:*\n\n` +
          `🏷️ *Task ID:* ${createdTask.task_id}\n` +
          `📝 *Name:* ${createdTask.task_name}\n` +
          `🟡 *Current Status:* ${createdTask.status}\n\n` +
          `Please select the new status:`
        );
        
        userStates.set(from, { 
          step: 'waiting_new_status', 
          data: { selectedTask: createdTask } 
        });
        
        await whatsappService.sendTaskStatusMenu(from);
        break;

      case 'add_another_task':
        await whatsappService.sendTextMessage(from, `🎆 Great! Let's add another task, ${userName}.\n\nPlease enter the sprint number:\n\n*Example:* 1, 2, 3, etc.`);
        userStates.set(from, { step: 'waiting_sprint_for_add' });
        break;

      case 'back_to_main_menu':
      default:
        await whatsappService.sendTextMessage(from, `🙏 Thank you for using Deun Daily Tracker, ${userName}! If you wish to perform anything else, just send *"hi"* to continue.`);
        userStates.set(from, { step: 'main_menu' });
        break;
    }
  }
  // Handle task remarks input
  async handleTaskRemarks(from, remarksText) {
    const currentState = userStates.get(from);
    const { sprintNumber, taskDate, taskName, taskId, taskType } = currentState.data;
    
    // Handle skip or empty remarks
    const remarks = (remarksText && remarksText.toLowerCase() !== 'skip') ? remarksText : '';

    // Create the task with remarks
    const newTask = await taskService.createTask({
      taskId,
      phoneNumber: from,
      sprintNumber: taskType === 'sprint' ? sprintNumber : null,
      taskName,
      taskDate,
      taskType,
      remarks
    });

    const taskTypeDisplay = taskType === 'sprint' ? `Sprint ${sprintNumber}` : 'Non-Sprint';

    await whatsappService.sendTextMessage(from, 
      `✅ *Task Created Successfully!*\n\n` +
      `🏷️ *Task ID:* ${newTask.task_id}\n` +
      `📝 *Task Name:* ${newTask.task_name}\n` +
      `🏷️ *Type:* ${taskTypeDisplay}\n` +
      `📅 *Date:* ${newTask.task_date}\n` +
      `🟡 *Status:* ${newTask.status}` +
      (newTask.remarks ? `\n📋 *Remarks:* ${newTask.remarks}` : '')
    );

    // Store the created task for potential status update
    userStates.set(from, { 
      step: 'task_created_options', 
      data: { createdTask: newTask } 
    });
    
    await whatsappService.sendTaskCreatedOptions(from);
  }

  // Handle status remarks input
  async handleStatusRemarks(from, remarksText) {
    const currentState = userStates.get(from);
    const { selectedTask, newStatus } = currentState.data;
    
    // Handle skip or empty remarks
    const remarks = (remarksText && remarksText.toLowerCase() !== 'skip') ? remarksText : '';

    const updatedTask = await taskService.updateTaskStatus(
      selectedTask.task_id, 
      from, 
      newStatus,
      remarks
    );

    await whatsappService.sendTextMessage(from, 
      `✅ *Task Status Updated Successfully!*\n\n` +
      `🏷️ *Task ID:* ${updatedTask.task_id}\n` +
      `📝 *Task Name:* ${updatedTask.task_name}\n` +
      `🔄 *Old Status:* ${selectedTask.status}\n` +
      `✨ *New Status:* ${updatedTask.status}` +
      (updatedTask.remarks ? `\n📋 *Remarks:* ${updatedTask.remarks}` : '') +
      `\n\n🙏 Thank you for the update! If you wish to perform anything else, just send *"hi"* to continue.`
    );

    userStates.set(from, { step: 'main_menu' });
  }

  // Send date selection for task update
  async sendDateSelectionForTaskUpdate(from) {
    const today = new Date();
    const todayStr = today.toISOString().split('T')[0];

    const buttons = [
      {
        type: 'reply',
        reply: {
          id: `update_date_${todayStr}`,
          title: '📅 Today'
        }
      },
      {
        type: 'reply',
        reply: {
          id: 'update_date_custom',
          title: '📝 Custom Date'
        }
      }
    ];

    await whatsappService.sendInteractiveButtons(
      from,
      'Select Date for Task Update 📅',
      `Which date tasks do you want to update?\n\n📅 *Today:* ${todayStr}\n📝 *Custom:* Enter any date (YYYY-MM-DD format)`,
      buttons
    );
    
    userStates.set(from, { step: 'waiting_date_for_task_update' });
  }

  // Handle date selection for task update
  async handleDateForTaskUpdate(from, input) {
    let selectedDate;
    
    if (input.startsWith('update_date_')) {
      if (input === 'update_date_custom') {
        await whatsappService.sendTextMessage(from, 'Please enter the date in the format: *YYYY-MM-DD*\n\n📅 *Examples:*\n• 2026-02-15\n• 2026-03-01');
        return;
      }
      selectedDate = input.replace('update_date_', '');
    } else {
      // Custom date input
      const dateRegex = /^\d{4}-\d{2}-\d{2}$/;
      if (!dateRegex.test(input)) {
        await whatsappService.sendTextMessage(from, '⚠️ Invalid date format!\n\nPlease enter date in YYYY-MM-DD format:\n\n*Examples:* 2026-02-15, 2026-03-01');
        return;
      }
      selectedDate = input;
    }
    
    // Get tasks for the selected date
    const tasks = await taskService.getTasksByPhoneAndDate(from, selectedDate);
    
    if (tasks.length === 0) {
      await whatsappService.sendTextMessage(from, `📋 No tasks found for ${selectedDate}\n\nWould you like to:\n• Try a different date\n• Send "hi" to return to main menu`);
      userStates.set(from, { step: 'main_menu' });
      return;
    }
    
    // Show available tasks as quick replies
    await this.sendTaskSelectionMenu(from, tasks, selectedDate, 0);
  }
  
  // Send task selection menu with pagination
  async sendTaskSelectionMenu(from, tasks, selectedDate, page = 0) {
    const maxButtonsPerPage = 2; // Keep max 2 tasks per page to leave room for pagination/search button
    const startIndex = page * maxButtonsPerPage;
    const endIndex = Math.min(startIndex + maxButtonsPerPage, tasks.length);
    const paginatedTasks = tasks.slice(startIndex, endIndex);
    
    const buttons = paginatedTasks.map(task => ({
      type: 'reply',
      reply: {
        id: `select_task_${task.task_id}`,
        title: `📋 ${task.task_id}`
      }
    }));
    
    // Add pagination or search button as the third option
    if (tasks.length > maxButtonsPerPage) {
      if (endIndex < tasks.length) {
        buttons.push({
          type: 'reply',
          reply: {
            id: `page_${page + 1}`,
            title: `➡️ More (${endIndex}/${tasks.length})`
          }
        });
      } else {
        buttons.push({
          type: 'reply',
          reply: {
            id: 'search_by_id',
            title: '🔍 Search by ID'
          }
        });
      }
    } else {
      buttons.push({
        type: 'reply',
        reply: {
          id: 'search_by_id',
          title: '🔍 Search by ID'
        }
      });
    }
    
    let taskList = `Tasks for *${selectedDate}*:\n\n`;
    paginatedTasks.forEach((task, index) => {
      taskList += `📋 *${task.task_id}* - ${task.task_name}\n🔄 Status: ${task.status}\n`;
      if (task.remarks) {
        taskList += `📝 Remarks: ${task.remarks}\n`;
      }
      taskList += '\n';
    });
    
    if (tasks.length > maxButtonsPerPage) {
      taskList += `Showing ${startIndex + 1}-${endIndex} of ${tasks.length} tasks`;
    }
    
    await whatsappService.sendInteractiveButtons(
      from,
      'Select Task to Update 🔄',
      taskList,
      buttons
    );
    
    userStates.set(from, { 
      step: 'waiting_task_selection',
      data: { tasks, selectedDate, currentPage: page }
    });
  }
  
  // Handle task selection
  async handleTaskSelection(from, buttonReply) {
    const currentState = userStates.get(from);
    const { tasks, selectedDate, currentPage } = currentState.data;
    
    if (buttonReply.startsWith('select_task_')) {
      const taskId = buttonReply.replace('select_task_', '');
      const selectedTask = tasks.find(task => task.task_id === taskId);
      
      if (selectedTask) {
        await whatsappService.sendTextMessage(from, 
          `📋 Selected Task:\n\n` +
          `🏷️ *Task ID:* ${selectedTask.task_id}\n` +
          `📝 *Task Name:* ${selectedTask.task_name}\n` +
          `🔄 *Current Status:* ${selectedTask.status}\n` +
          `📅 *Date:* ${selectedTask.task_date}` +
          (selectedTask.remarks ? `\n📝 *Current Remarks:* ${selectedTask.remarks}` : '') +
          `\n\nWhat's the new status?`
        );
        
        userStates.set(from, { 
          step: 'waiting_new_status', 
          data: { selectedTask } 
        });
        
        await whatsappService.sendTaskStatusMenu(from);
      }
    } else if (buttonReply.startsWith('page_')) {
      const newPage = parseInt(buttonReply.replace('page_', ''));
      await this.sendTaskSelectionMenu(from, tasks, selectedDate, newPage);
    } else if (buttonReply === 'search_by_id') {
      await whatsappService.sendTextMessage(from, 'Please enter the *Task ID* or *Task Name* to search:\n\n*Example:* TASK-123 or "Bug fix"');
      userStates.set(from, { step: 'waiting_task_search' });
    }
  }

  // Handle sprint number for export
  async handleSprintForExport(from, sprintText) {
    const sprintNumber = parseInt(sprintText.trim());
    
    // Get user info for personalized messages
    const user = await userService.getUserByPhoneNumber(from);
    
    if (isNaN(sprintNumber)) {
      await whatsappService.sendTextMessage(from, '⚠️ Invalid sprint number!\n\nPlease enter a valid number:\n\n*Examples:* 1, 2, 3, etc.');
      return;
    }

    await whatsappService.sendTextMessage(from, `🔄 Generating sprint ${sprintNumber} files... Please wait.`);

    try {
      // Get tasks for the sprint
      const tasks = await taskService.getTasksByPhoneAndSprint(from, sprintNumber);
      
      if (tasks.length === 0) {
        await whatsappService.sendTextMessage(from, `📋 No tasks found for Sprint ${sprintNumber}\n\nPlease try a different sprint number or send "hi" to return to main menu.`);
        userStates.set(from, { step: 'main_menu' });
        return;
      }

      // Generate text summary first
      const summaryReport = this.generateSummaryReport(tasks, sprintNumber);
      await whatsappService.sendTextMessage(from, summaryReport);

      await whatsappService.sendTextMessage(from, '📄 Generating CSV file...');

      try {
        // Generate and send CSV file
        const csvFile = await fileService.generateCSVFile(tasks, sprintNumber);
        await whatsappService.sendDocument(from, csvFile.path, csvFile.filename, `Sprint ${sprintNumber} data export in CSV format`);
        
        // Clean up CSV file after sending
        setTimeout(() => fileService.cleanupFile(csvFile.path), 5000);

      } catch (csvError) {
        console.error('CSV generation failed:', csvError);
        await whatsappService.sendTextMessage(from, '⚠️ CSV file generation failed. Continuing with PDF generation...');
      }

      await whatsappService.sendTextMessage(from, '📑 Generating PDF report...');

      try {
        // Generate and send PDF file
        const pdfFile = await fileService.generatePDFFile(tasks, sprintNumber);
        await whatsappService.sendDocument(from, pdfFile.path, pdfFile.filename, `Sprint ${sprintNumber} detailed report in PDF format`);
        
        // Clean up PDF file after sending
        setTimeout(() => fileService.cleanupFile(pdfFile.path), 5000);

      } catch (pdfError) {
        console.error('PDF generation failed:', pdfError);
        await whatsappService.sendTextMessage(from, '⚠️ PDF generation failed, but CSV export was successful.');
      }

      await whatsappService.sendTextMessage(from, 
        '✅ *Export Complete!* 🎉\n\n' +
        '📄 Files sent to your WhatsApp chat\n' +
        '💾 Download and save them to your device\n\n' +
        `🙏 Thank you for using Deun Daily Tracker, ${user?.name || 'there'}!\n` +
        'Send "hi" for more options.'
      );
      
      userStates.set(from, { step: 'main_menu' });

    } catch (error) {
      console.error('Error generating export:', error);
      await whatsappService.sendTextMessage(from, `❌ Error generating export, ${user?.name || 'there'}. Please try again later or send "hi" to return to main menu.`);
      userStates.set(from, { step: 'main_menu' });
    }
  }

  // Generate CSV report
  generateCSVReport(tasks, sprintNumber) {
    const header = 'Task ID,Task Name,Status,Date,Remarks,Created At';
    const rows = tasks.map(task => {
      const csvRow = [
        `"${task.task_id}"`,
        `"${task.task_name}"`,
        `"${task.status}"`,
        `"${task.task_date}"`,
        `"${task.remarks || ''}"`,
        `"${task.created_at}"`
      ].join(',');
      return csvRow;
    });
    
    return [header, ...rows].join('\n');
  }

  // Generate text-based summary report
  generateSummaryReport(tasks, sprintNumber) {
    const totalTasks = tasks.length;
    
    // Count tasks by status
    const statusCounts = tasks.reduce((acc, task) => {
      acc[task.status] = (acc[task.status] || 0) + 1;
      return acc;
    }, {});

    // Get date range
    const dates = tasks.map(task => new Date(task.task_date));
    const minDate = new Date(Math.min(...dates));
    const maxDate = new Date(Math.max(...dates));

    let report = `📊 *SPRINT ${sprintNumber} SUMMARY REPORT*\n`;
    report += `═══════════════════════════════\n\n`;
    
    report += `📈 *Overview:*\n`;
    report += `• Total Tasks: ${totalTasks}\n`;
    report += `• Date Range: ${minDate.toISOString().split('T')[0]} to ${maxDate.toISOString().split('T')[0]}\n`;
    report += `• Generated: ${new Date().toLocaleString()}\n\n`;
    
    report += `📊 *Status Breakdown:*\n`;
    Object.entries(statusCounts).forEach(([status, count]) => {
      const percentage = ((count / totalTasks) * 100).toFixed(1);
      report += `• ${status}: ${count} (${percentage}%)\n`;
    });
    
    report += `\n📋 *Task Details:*\n`;
    report += `──────────────────────────────\n\n`;
    
    tasks.forEach((task, index) => {
      report += `${index + 1}. *${task.task_id}*\n`;
      report += `   📝 ${task.task_name}\n`;
      report += `   🔄 Status: ${task.status}\n`;
      report += `   📅 Date: ${task.task_date}\n`;
      if (task.remarks) {
        report += `   💭 Remarks: ${task.remarks}\n`;
      }
      report += '\n';
    });
    
    report += `═══════════════════════════════\n`;
    report += `Generated by Deun Daily Tracker 🚀`;
    
    return report;
  }

  // Send sprint selection menu for export
  async sendSprintSelectionMenu(from) {
    try {
      const availableSprints = await taskService.getAvailableSprints(from);
      
      if (availableSprints.length === 0) {
        await whatsappService.sendTextMessage(from, '📋 No sprints found!\n\nYou need to create some tasks first.\nSend "hi" to return to main menu.');
        userStates.set(from, { step: 'main_menu' });
        return;
      }

      await this.showSprintOptions(from, availableSprints, 0);
      
    } catch (error) {
      console.error('Error getting available sprints:', error);
      await whatsappService.sendTextMessage(from, '❌ Error loading sprints. Please try again later or send "hi" to return to main menu.');
      userStates.set(from, { step: 'main_menu' });
    }
  }

  // Show sprint options with pagination
  async showSprintOptions(from, sprints, page = 0) {
    const maxButtonsPerPage = 2; // Keep max 2 sprints per page to leave room for pagination/custom
    const startIndex = page * maxButtonsPerPage;
    const endIndex = Math.min(startIndex + maxButtonsPerPage, sprints.length);
    const paginatedSprints = sprints.slice(startIndex, endIndex);
    
    const buttons = paginatedSprints.map(sprint => ({
      type: 'reply',
      reply: {
        id: `export_sprint_${sprint.sprint_number}`,
        title: `🏃 Sprint ${sprint.sprint_number}`
      }
    }));
    
    // Add pagination or custom option as the third option
    if (sprints.length > maxButtonsPerPage) {
      if (endIndex < sprints.length) {
        buttons.push({
          type: 'reply',
          reply: {
            id: `export_page_${page + 1}`,
            title: `➡️ More (${endIndex}/${sprints.length})`
          }
        });
      } else {
        buttons.push({
          type: 'reply',
          reply: {
            id: 'export_custom_sprint',
            title: '📝 Enter Number'
          }
        });
      }
    } else {
      buttons.push({
        type: 'reply',
        reply: {
          id: 'export_custom_sprint',
          title: '📝 Enter Number'
        }
      });
    }
    
    let sprintList = `Available Sprints:\n\n`;
    paginatedSprints.forEach(sprint => {
      sprintList += `🏃 *Sprint ${sprint.sprint_number}* - ${sprint.task_count} tasks\n`;
    });
    
    if (sprints.length > maxButtonsPerPage) {
      sprintList += `\nShowing ${startIndex + 1}-${endIndex} of ${sprints.length} sprints`;
    }
    
    await whatsappService.sendInteractiveButtons(
      from,
      'Select Sprint to Export 📊',
      sprintList,
      buttons
    );
    
    userStates.set(from, { 
      step: 'waiting_sprint_for_export',
      data: { availableSprints: sprints, currentPage: page }
    });
  }

  // Handle sprint selection for export
  async handleSprintSelectionForExport(from, buttonReply) {
    const currentState = userStates.get(from);
    
    if (buttonReply.startsWith('export_sprint_')) {
      const sprintNumber = parseInt(buttonReply.replace('export_sprint_', ''));
      await this.handleSprintForExport(from, sprintNumber.toString());
    } else if (buttonReply.startsWith('export_page_')) {
      const newPage = parseInt(buttonReply.replace('export_page_', ''));
      const { availableSprints } = currentState.data;
      await this.showSprintOptions(from, availableSprints, newPage);
    } else if (buttonReply === 'export_custom_sprint') {
      await whatsappService.sendTextMessage(from, 'Please enter the sprint number you want to export:\n\n*Example:* 1, 2, 3, etc.');
      // Keep the same state so manual input works
    }
  }

  // Handle feature idea input
  async handleFeatureIdea(from, ideaText) {
    if (!ideaText || ideaText.length < 5) {
      await whatsappService.sendTextMessage(from, 
        '💭 Please share a bit more detail about your idea!\n\n' +
        '*Examples:*\n' +
        '• "Add voice notes for quick thoughts"\n' +
        '• "Organize notes by categories or tags"\n' +
        '• "Set reminders for important notes"\n\n' +
        '✨ What features would make Casual Notes perfect for you?'
      );
      return;
    }

    try {
      // Get user info for personalized response
      const user = await userService.getUserByPhoneNumber(from);
      const userName = user?.name || 'there';
      
      // Save feature idea to database
      await userService.saveFeatureIdea(from, ideaText, userName);
      
      await whatsappService.sendTextMessage(from, 
        `🙏 Thank you for your amazing suggestion, ${userName}! 🌟\n\n` +
        `💡 Your idea: "${ideaText}"\n\n` +
        `✅ We've saved your feedback and our team will definitely consider it when building the Casual Notes feature!\n\n` +
        `🚀 Your input helps us create better tools for everyone.\n\n` +
        `If you wish to perform anything else, just send *\"hi\"* to continue.`
      );
      
      userStates.set(from, { step: 'main_menu' });
      
    } catch (error) {
      console.error('Error saving feature idea:', error);
      await whatsappService.sendTextMessage(from, 
        `Thank you for your suggestion, ${user?.name || 'there'}! 💡\n\n` +
        `We appreciate your feedback and will consider it for the Casual Notes feature.\n\n` +
        `If you wish to perform anything else, just send *\"hi\"* to continue.`
      );
      userStates.set(from, { step: 'main_menu' });
    }
  }

  // Handle task type selection
  async handleTaskTypeSelection(from, buttonReply) {
    const taskType = buttonReply === 'task_type_sprint' ? 'sprint' : 'non-sprint';
    
    if (taskType === 'sprint') {
      const user = await userService.getUserByPhoneNumber(from);
      const userName = user?.name || 'there';
      await whatsappService.sendTextMessage(from, `Let's create a Sprint task, ${userName}! 🏃\n\nPlease enter the sprint number:\n\n*Example:* 1, 2, 3, etc.`);
      userStates.set(from, { step: 'waiting_sprint_for_add', data: { taskType } });
    } else {
      await whatsappService.sendDateSelectionMenu(from);
      userStates.set(from, { step: 'waiting_date_for_add', data: { taskType } });
    }
  }

  // Handle view options selection
  async handleViewOptionsSelection(from, buttonReply) {
    const currentState = userStates.get(from);
    const { viewType } = currentState.data;
    
    if (buttonReply === 'view_sprint_tasks') {
      if (viewType === 'daily') {
        await this.sendDateSelectionForView(from, 'sprint');
      } else {
        await whatsappService.sendTextMessage(from, 'Please enter the sprint number to view:\n\n*Example:* 1, 2, 3, etc.');
        userStates.set(from, { step: 'waiting_sprint_for_updates' });
      }
    } else if (buttonReply === 'view_non_sprint_tasks') {
      await whatsappService.sendNonSprintViewOptions(from);
      userStates.set(from, { step: 'waiting_non_sprint_view' });
    } else if (buttonReply === 'view_all_tasks') {
      await this.sendDateSelectionForView(from, 'all');
    }
  }

  // Handle non-sprint view selection
  async handleNonSprintViewSelection(from, buttonReply) {
    if (buttonReply === 'non_sprint_daily') {
      await this.sendDateSelectionForView(from, 'non-sprint');
    } else if (buttonReply === 'non_sprint_range') {
      await whatsappService.sendTextMessage(from, 
        'Please enter the start date for the range (YYYY-MM-DD):\n\n' +
        '*Examples:*\n' +
        '• 2026-02-01 (First of February)\n' +
        '• 2026-02-08 (Start of last week)'
      );
      userStates.set(from, { step: 'waiting_date_range_start' });
    }
  }

  // Handle date range start
  async handleDateRangeStart(from, startDateText) {
    const dateRegex = /^\d{4}-\d{2}-\d{2}$/;
    
    if (!dateRegex.test(startDateText)) {
      await whatsappService.sendTextMessage(from, '⚠️ Invalid date format!\n\nPlease enter the start date as: *YYYY-MM-DD*\n\n*Examples:* 2026-02-01, 2026-02-08');
      return;
    }

    await whatsappService.sendTextMessage(from, 
      `Start date set: ${startDateText}\n\n` +
      'Now please enter the end date (YYYY-MM-DD):\n\n' +
      '*Examples:*\n' +
      `• ${new Date().toISOString().split('T')[0]} (Today)\n` +
      `• ${new Date(Date.now() + 7*24*60*60*1000).toISOString().split('T')[0]} (Next Week)`
    );
    
    userStates.set(from, { step: 'waiting_date_range_end', data: { startDate: startDateText } });
  }

  // Handle date range end
  async handleDateRangeEnd(from, endDateText) {
    const dateRegex = /^\d{4}-\d{2}-\d{2}$/;
    
    if (!dateRegex.test(endDateText)) {
      await whatsappService.sendTextMessage(from, '⚠️ Invalid date format!\n\nPlease enter the end date as: *YYYY-MM-DD*\n\n*Examples:* 2026-02-15, 2026-02-22');
      return;
    }

    const currentState = userStates.get(from);
    const { startDate } = currentState.data;
    
    // Validate date range
    if (new Date(endDateText) < new Date(startDate)) {
      await whatsappService.sendTextMessage(from, '⚠️ End date cannot be before start date!\n\nPlease enter a valid end date:');
      return;
    }

    try {
      const tasks = await taskService.getNonSprintTasksByDateRange(from, startDate, endDateText);
      const formattedTasks = taskService.formatTasksForDisplay(tasks);
      
      await whatsappService.sendTextMessage(from, `📝 *Non-Sprint Tasks from ${startDate} to ${endDateText}:*\n\n${formattedTasks}`);
      await whatsappService.sendMainMenu(from);
      userStates.set(from, { step: 'main_menu' });
    } catch (error) {
      console.error('Error getting non-sprint tasks by date range:', error);
      await whatsappService.sendTextMessage(from, '❌ Error retrieving tasks. Please try again later.');
      userStates.set(from, { step: 'main_menu' });
    }
  }

  // Send date selection for task move
  async sendDateSelectionForCopy(from) {
    const today = new Date();
    const todayStr = today.toISOString().split('T')[0];
    
    const yesterday = new Date(today);
    yesterday.setDate(today.getDate() - 1);
    const yesterdayStr = yesterday.toISOString().split('T')[0];

    const buttons = [
      {
        type: 'reply',
        reply: {
          id: `copy_date_${todayStr}`,
          title: `📅 Today`
        }
      },
      {
        type: 'reply',
        reply: {
          id: `copy_date_${yesterdayStr}`,
          title: `📆 Yesterday`
        }
      },
      {
        type: 'reply',
        reply: {
          id: 'copy_date_custom',
          title: '📝 Custom Date'
        }
      }
    ];

    await whatsappService.sendInteractiveButtons(
      from,
      'Select Source Date 📅',
      `Which date should I look for tasks to move?\n\n📅 *Today:* ${todayStr}\n📆 *Yesterday:* ${yesterdayStr}\n📝 *Custom:* Enter any date`,
      buttons
    );
    
    userStates.set(from, { step: 'waiting_date_for_copy' });
  }

  // Handle move task selection
  async handleMoveTaskSelection(from, buttonReply) {
    const currentState = userStates.get(from);
    const { tasks, selectedDate } = currentState.data;
    
    if (buttonReply.startsWith('copy_task_')) {
      const taskId = buttonReply.replace('copy_task_', '');
      const selectedTask = tasks.find(task => task.task_id === taskId);
      
      if (selectedTask) {
        await whatsappService.sendTextMessage(from, 
          `📅 Selected Task to Move:\n\n` +
          `🏷️ *Task ID:* ${selectedTask.task_id}\n` +
          `📝 *Name:* ${selectedTask.task_name}\n` +
          `🔄 *Status:* ${selectedTask.status}\n` +
          `📅 *Current Date:* ${selectedTask.task_date}\n\n` +
          `Please enter the new date (YYYY-MM-DD):\n\n` +
          `*Examples:*\n` +
          `• ${new Date(Date.now() + 24*60*60*1000).toISOString().split('T')[0]} (Tomorrow)\n` +
          `• 2026-02-20 (Specific date)\n\n` +
          `💡 The task will be moved to this date and history will be tracked.`
        );
        
        userStates.set(from, { 
          step: 'waiting_move_target_date', 
          data: { taskToMove: selectedTask } 
        });
      }
    } else if (buttonReply.startsWith('page_copy_')) {
      const newPage = parseInt(buttonReply.replace('page_copy_', ''));
      await this.sendMoveTaskSelectionMenu(from, tasks, selectedDate, newPage);
    } else if (buttonReply === 'search_task_move') {
      await whatsappService.sendTextMessage(from, 'Please enter the *Task ID* or *Task Name* to search:\n\n*Example:* TASK-123 or "Bug fix"');
      userStates.set(from, { step: 'waiting_move_task_search' });
    }
  }

  // Handle copy target date
  async handleCopyTargetDate(from, targetDateText) {
    const dateRegex = /^\d{4}-\d{2}-\d{2}$/;
    
    if (!dateRegex.test(targetDateText)) {
      await whatsappService.sendTextMessage(from, '⚠️ Invalid date format!\n\nPlease enter the target date as: *YYYY-MM-DD*\n\n*Examples:* 2026-02-16, 2026-02-20');
      return;
    }

    const currentState = userStates.get(from);
    const { taskToCopy } = currentState.data;
    
    try {
      const result = await taskService.copyTaskToDate(taskToCopy.task_id, from, targetDateText);
      
      const user = await userService.getUserByPhoneNumber(from);
      const userName = user?.name || 'there';
      
      await whatsappService.sendTextMessage(from, 
        `✅ *Task Moved Successfully, ${userName}!* 🎉\n\n` +
        `📋 *Task Details:*\n` +
        `• ID: ${result.updatedTask.task_id}\n` +
        `• Name: ${result.updatedTask.task_name}\n` +
        `• Status: ${result.updatedTask.status}\n` +
        `• Previous Date: ${result.originalDate}\n` +
        `• New Date: ${result.updatedTask.task_date}\n\n` +
        `📝 *Note:* Task has been moved to the new date. History is tracked separately.\n\n` +
        `If you wish to perform anything else, just send *\"hi\"* to continue.`
      );
      
      userStates.set(from, { step: 'main_menu' });
      
    } catch (error) {
      console.error('Error copying task:', error);
      await whatsappService.sendTextMessage(from, '❌ Error moving task. Please try again later or send "hi" to return to main menu.');
      userStates.set(from, { step: 'main_menu' });
    }
  }

  // Send move task selection menu
  async sendMoveTaskSelectionMenu(from, tasks, selectedDate, page = 0) {
    const maxButtonsPerPage = 2;
    const startIndex = page * maxButtonsPerPage;
    const endIndex = Math.min(startIndex + maxButtonsPerPage, tasks.length);
    const paginatedTasks = tasks.slice(startIndex, endIndex);
    
    const buttons = paginatedTasks.map(task => ({
      type: 'reply',
      reply: {
        id: `copy_task_${task.task_id}`,
        title: `📅 ${task.task_id}`
      }
    }));
    
    // Add pagination or search button
    if (tasks.length > maxButtonsPerPage) {
      if (endIndex < tasks.length) {
        buttons.push({
          type: 'reply',
          reply: {
            id: `page_copy_${page + 1}`,
            title: `➡️ More (${endIndex}/${tasks.length})`
          }
        });
      } else {
        buttons.push({
          type: 'reply',
          reply: {
            id: 'search_task_move',
            title: '🔍 Search by ID'
          }
        });
      }
    } else {
      buttons.push({
        type: 'reply',
        reply: {
          id: 'search_task_copy',
          title: '🔍 Search by ID'
        }
      });
    }
    
    let taskList = `Tasks for *${selectedDate}*:\n\n`;
    paginatedTasks.forEach((task, index) => {
      taskList += `📅 *${task.task_id}* - ${task.task_name}\n🔄 Status: ${task.status}\n`;
      taskList += `🏷️ Type: ${task.task_type === 'sprint' ? `Sprint ${task.sprint_number}` : 'Non-Sprint'}\n`;
      if (task.remarks) {
        taskList += `📝 Remarks: ${task.remarks}\n`;
      }
      taskList += '\n';
    });
    
    if (tasks.length > maxButtonsPerPage) {
      taskList += `Showing ${startIndex + 1}-${endIndex} of ${tasks.length} tasks`;
    }
    
    await whatsappService.sendInteractiveButtons(
      from,
      'Select Task to Move 📅',
      taskList,
      buttons
    );
    
    userStates.set(from, { 
      step: 'waiting_move_task_selection',
      data: { tasks, selectedDate, currentPage: page }
    });
  }

  // Send notes menu
  async sendNotesMenu(from, userName) {
    const buttons = [
      {
        type: 'reply',
        reply: {
          id: 'view_notes',
          title: '👀 View Notes'
        }
      },
      {
        type: 'reply',
        reply: {
          id: 'add_note',
          title: '📝 Add Note'
        }
      }
    ];

    await whatsappService.sendInteractiveButtons(
      from,
      'Daily Notes 📝',
      `Hi ${userName}! What would you like to do?`,
      buttons
    );
  }

  // Handle notes menu selection
  async handleNotesMenuSelection(from, buttonReply, userName) {
    if (buttonReply === 'add_note') {
      await whatsappService.sendTextMessage(from, 
        `📝 Add a New Note\n\n` +
        `Write your thoughts, ideas, reminders, or anything you'd like to remember!\n\n` +
        `✍️ *Just type your note and I'll save it for today.*`
      );
      userStates.set(from, { step: 'waiting_note_content' });
    } else if (buttonReply === 'view_notes') {
      await this.sendNotesViewMenu(from);
    } else {
      await whatsappService.sendMainMenu(from, userName);
      userStates.set(from, { step: 'main_menu' });
    }
  }

  // Send notes view menu
  async sendNotesViewMenu(from) {
    const buttons = [
      {
        type: 'reply',
        reply: {
          id: 'today_notes',
          title: '📅 Today\'s Notes'
        }
      },
      {
        type: 'reply',
        reply: {
          id: 'recent_notes',
          title: '📋 Recent Notes'
        }
      },
      {
        type: 'reply',
        reply: {
          id: 'date_notes',
          title: '🗓️ Specific Date'
        }
      }
    ];

    await whatsappService.sendInteractiveButtons(
      from,
      'View Notes 👀',
      'Which notes would you like to see?',
      buttons
    );
    
    userStates.set(from, { step: 'waiting_notes_view_selection' });
  }

  // Handle notes view selection
  async handleNotesViewSelection(from, buttonReply, userName) {
    const user = await userService.createOrGetUser(from);
    
    if (buttonReply === 'today_notes') {
      const today = new Date().toISOString().split('T')[0];
      const notes = await noteService.getNotesByPhoneAndDate(from, today);
      const formattedNotes = noteService.formatNotesForDisplay(notes);
      
      await whatsappService.sendTextMessage(from, 
        `📅 *Today's Notes (${today}):*\n\n${formattedNotes}`
      );
      await whatsappService.sendMainMenu(from, user.name);
      userStates.set(from, { step: 'main_menu' });
    } else if (buttonReply === 'recent_notes') {
      const notes = await noteService.getRecentNotes(from, 10);
      const formattedNotes = noteService.formatNotesForDisplay(notes);
      
      await whatsappService.sendTextMessage(from, 
        `📋 *Your Recent Notes*\n\n${formattedNotes}\n\n` +
        `💡 *Tip:* Use "Specific Date" to see notes for particular dates!`
      );
      await whatsappService.sendMainMenu(from, user.name);
      userStates.set(from, { step: 'main_menu' });
    } else if (buttonReply === 'date_notes') {
      await this.sendDateSelectionForNotes(from);
    } else {
      await whatsappService.sendMainMenu(from, userName);
      userStates.set(from, { step: 'main_menu' });
    }
  }

  // Handle note content input
  async handleNoteContent(from, noteContent) {
    if (!noteContent || noteContent.trim().length === 0) {
      await whatsappService.sendTextMessage(from, '⚠️ Please enter some content for your note!');
      return;
    }

    const user = await userService.createOrGetUser(from);
    const today = new Date().toISOString().split('T')[0];
    
    try {
      const note = await noteService.createNote(
        from,
        user.name || 'User',
        noteContent.trim(),
        today
      );

      await whatsappService.sendTextMessage(from,
        `✅ *Note Saved Successfully!*\n\n` +
        `📅 *Date:* ${today}\n` +
        `📝 *Content:* ${noteContent}\n\n` +
        `🎉 Your note has been saved and can be viewed anytime!`
      );
      
      await whatsappService.sendMainMenu(from, user.name);
      userStates.set(from, { step: 'main_menu' });
    } catch (error) {
      console.error('Error saving note:', error);
      await whatsappService.sendTextMessage(from, '❌ Failed to save note. Please try again.');
    }
  }

  // Send date selection for notes viewing
  async sendDateSelectionForNotes(from) {
    const today = new Date();
    const todayStr = today.toISOString().split('T')[0];
    
    const yesterday = new Date(today);
    yesterday.setDate(today.getDate() - 1);
    const yesterdayStr = yesterday.toISOString().split('T')[0];

    const buttons = [
      {
        type: 'reply',
        reply: {
          id: `view_date_${todayStr}`,
          title: `📅 Today`
        }
      },
      {
        type: 'reply',
        reply: {
          id: `view_date_${yesterdayStr}`,
          title: `📆 Yesterday`
        }
      },
      {
        type: 'reply',
        reply: {
          id: 'view_date_range',
          title: '📊 Date Range'
        }
      }
    ];

    await whatsappService.sendInteractiveButtons(
      from,
      'View Notes 👀',
      `Which notes would you like to see?

📅 *Today:* ${todayStr}
📆 *Yesterday:* ${yesterdayStr}
📊 *Date Range:* Choose custom range`,
      buttons
    );
    
    userStates.set(from, { step: 'waiting_date_for_notes_view' });
  }

  // Handle date selection for notes viewing
  async handleDateForNotesView(from, input) {
    const user = await userService.createOrGetUser(from);
    
    if (typeof input === 'string' && input.startsWith('view_date_')) {
      if (input === 'view_date_range') {
        await whatsappService.sendTextMessage(from, 
          'Please enter the start date for the range (YYYY-MM-DD):\n\n' +
          '*Examples:*\n' +
          '• 2026-02-01 (First of February)\n' +
          '• 2026-02-08 (Start of week)'
        );
        userStates.set(from, { step: 'waiting_notes_date_range_start' });
        return;
      }
      
      // Extract date from button reply
      const selectedDate = input.replace('view_date_', '');
      const notes = await noteService.getNotesByPhoneAndDate(from, selectedDate);
      const formattedNotes = noteService.formatNotesForDisplay(notes);
      
      await whatsappService.sendTextMessage(from, 
        `📝 *Notes for ${selectedDate}:*

${formattedNotes}`
      );
      await whatsappService.sendMainMenu(from, user.name);
      userStates.set(from, { step: 'main_menu' });
      return;
    }
    
    // Handle custom date input
    const dateRegex = /^\\d{4}-\\d{2}-\\d{2}$/;
    
    if (!dateRegex.test(input)) {
      await whatsappService.sendTextMessage(from, 'Invalid date format. Please enter date in YYYY-MM-DD format:');
      return;
    }

    const notes = await noteService.getNotesByPhoneAndDate(from, input);
    const formattedNotes = noteService.formatNotesForDisplay(notes);
    
    await whatsappService.sendTextMessage(from, 
      `📝 *Notes for ${input}:*

${formattedNotes}`
    );
    await whatsappService.sendMainMenu(from, user.name);
    userStates.set(from, { step: 'main_menu' });
  }

  // Handle notes date range start
  async handleNotesDateRangeStart(from, startDateText) {
    const dateRegex = /^\\d{4}-\\d{2}-\\d{2}$/;
    
    if (!dateRegex.test(startDateText)) {
      await whatsappService.sendTextMessage(from, '⚠️ Invalid date format!\n\nPlease enter the start date as: *YYYY-MM-DD*\n\n*Examples:* 2026-02-01, 2026-02-08');
      return;
    }

    await whatsappService.sendTextMessage(from, 
      `Start date set: ${startDateText}\n\n` +
      'Now please enter the end date (YYYY-MM-DD):\n\n' +
      '*Examples:*\n' +
      `• ${new Date().toISOString().split('T')[0]} (Today)\n` +
      `• ${new Date(Date.now() + 7*24*60*60*1000).toISOString().split('T')[0]} (Next Week)`
    );
    
    userStates.set(from, { step: 'waiting_notes_date_range_end', data: { startDate: startDateText } });
  }

  // Handle notes date range end
  async handleNotesDateRangeEnd(from, endDateText) {
    const dateRegex = /^\\d{4}-\\d{2}-\\d{2}$/;
    
    if (!dateRegex.test(endDateText)) {
      await whatsappService.sendTextMessage(from, '⚠️ Invalid date format!\n\nPlease enter the end date as: *YYYY-MM-DD*\n\n*Examples:* 2026-02-15, 2026-02-22');
      return;
    }

    const currentState = userStates.get(from);
    const { startDate } = currentState.data;
    const user = await userService.createOrGetUser(from);
    
    // Validate date range
    if (new Date(endDateText) < new Date(startDate)) {
      await whatsappService.sendTextMessage(from, '⚠️ End date cannot be before start date!\n\nPlease enter a valid end date:');
      return;
    }

    try {
      const notes = await noteService.getNotesByDateRange(from, startDate, endDateText);
      const formattedNotes = noteService.formatNotesForDisplay(notes);
      
      await whatsappService.sendTextMessage(from, 
        `📝 *Notes from ${startDate} to ${endDateText}:*

${formattedNotes}`
      );
      await whatsappService.sendMainMenu(from, user.name);
      userStates.set(from, { step: 'main_menu' });
    } catch (error) {
      console.error('Error fetching notes by date range:', error);
      await whatsappService.sendTextMessage(from, '❌ Error retrieving notes. Please try again.');
      await whatsappService.sendMainMenu(from, user.name);
      userStates.set(from, { step: 'main_menu' });
    }
  }
}

export default new WebhookController();