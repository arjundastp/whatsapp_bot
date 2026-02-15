import { pool } from '../db.js';

class TaskService {
  
  // Create a new task
  async createTask(taskData) {
    const { taskId, phoneNumber, sprintNumber = null, taskName, taskDate, taskType = 'sprint', remarks = '' } = taskData;
    
    try {
      const result = await pool.query(
        `INSERT INTO tasks (task_id, phone_number, sprint_number, task_name, task_type, task_date, remarks) 
         VALUES ($1, $2, $3, $4, $5, $6, $7) RETURNING *`,
        [taskId, phoneNumber, sprintNumber, taskName, taskType, taskDate, remarks]
      );

      return result.rows[0];
    } catch (error) {
      console.error('Error creating task:', error);
      throw error;
    }
  }

  // Get tasks by phone number and date
  async getTasksByPhoneAndDate(phoneNumber, date) {
    try {
      const result = await pool.query(
        `SELECT * FROM tasks 
         WHERE phone_number = $1 AND task_date = $2 
         ORDER BY created_at DESC`,
        [phoneNumber, date]
      );

      return result.rows;
    } catch (error) {
      console.error('Error getting tasks by phone and date:', error);
      throw error;
    }
  }

  // Get tasks by phone number and sprint
  async getTasksByPhoneAndSprint(phoneNumber, sprintNumber) {
    try {
      const result = await pool.query(
        `SELECT * FROM tasks 
         WHERE phone_number = $1 AND sprint_number = $2 AND task_type = 'sprint'
         ORDER BY task_date DESC, created_at DESC`,
        [phoneNumber, sprintNumber]
      );

      return result.rows;
    } catch (error) {
      console.error('Error getting tasks by phone and sprint:', error);
      throw error;
    }
  }

  // Get task by ID or name
  async getTaskByIdOrName(phoneNumber, taskIdOrName) {
    try {
      const result = await pool.query(
        `SELECT * FROM tasks 
         WHERE phone_number = $1 AND (task_id = $2 OR task_name ILIKE $3)
         ORDER BY created_at DESC`,
        [phoneNumber, taskIdOrName, `%${taskIdOrName}%`]
      );

      return result.rows;
    } catch (error) {
      console.error('Error getting task by ID or name:', error);
      throw error;
    }
  }

  // Get available sprint numbers for a user
  async getAvailableSprints(phoneNumber) {
    try {
      const result = await pool.query(
        `SELECT DISTINCT sprint_number, COUNT(*) as task_count
         FROM tasks 
         WHERE phone_number = $1 AND task_type = 'sprint' AND sprint_number IS NOT NULL
         GROUP BY sprint_number 
         ORDER BY sprint_number DESC`,
        [phoneNumber]
      );

      return result.rows;
    } catch (error) {
      console.error('Error getting available sprints:', error);
      throw error;
    }
  }

  // Get non-sprint tasks by phone number and date
  async getNonSprintTasksByPhoneAndDate(phoneNumber, date) {
    try {
      const result = await pool.query(
        `SELECT * FROM tasks 
         WHERE phone_number = $1 AND task_date = $2 AND task_type = 'non-sprint'
         ORDER BY created_at DESC`,
        [phoneNumber, date]
      );

      return result.rows;
    } catch (error) {
      console.error('Error getting non-sprint tasks by phone and date:', error);
      throw error;
    }
  }

  // Get non-sprint tasks by date range
  async getNonSprintTasksByDateRange(phoneNumber, startDate, endDate) {
    try {
      const result = await pool.query(
        `SELECT * FROM tasks 
         WHERE phone_number = $1 AND task_date BETWEEN $2 AND $3 AND task_type = 'non-sprint'
         ORDER BY task_date DESC, created_at DESC`,
        [phoneNumber, startDate, endDate]
      );

      return result.rows;
    } catch (error) {
      console.error('Error getting non-sprint tasks by date range:', error);
      throw error;
    }
  }

  // Copy task to new date
  async copyTaskToDate(taskId, phoneNumber, newDate) {
    try {
      // Get original task
      const originalTask = await pool.query(
        'SELECT * FROM tasks WHERE task_id = $1 AND phone_number = $2',
        [taskId, phoneNumber]
      );

      if (originalTask.rows.length === 0) {
        throw new Error('Task not found');
      }

      const task = originalTask.rows[0];
      
      // Generate new task ID with suffix
      const newTaskId = `${taskId}-${newDate.replace(/-/g, '')}`;
      
      // Check if new task ID already exists
      const exists = await this.taskIdExists(newTaskId);
      let finalTaskId = newTaskId;
      let counter = 1;
      
      while (await this.taskIdExists(finalTaskId)) {
        finalTaskId = `${newTaskId}-${counter}`;
        counter++;
      }

      // Create new task with copied data
      const result = await pool.query(
        `INSERT INTO tasks (task_id, phone_number, sprint_number, task_name, task_type, status, remarks, task_date) 
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8) RETURNING *`,
        [
          finalTaskId, 
          task.phone_number, 
          task.sprint_number, 
          task.task_name, 
          task.task_type,
          task.status, // Copy original task status
          `Copied from ${task.task_date}. Original remarks: ${task.remarks || 'None'}`, 
          newDate
        ]
      );

      return {
        originalTask: task,
        copiedTask: result.rows[0]
      };
    } catch (error) {
      console.error('Error copying task to date:', error);
      throw error;
    }
  }

  // Get tasks by phone number and date (both sprint and non-sprint)
  async getAllTasksByPhoneAndDate(phoneNumber, date) {
    try {
      const result = await pool.query(
        `SELECT * FROM tasks 
         WHERE phone_number = $1 AND task_date = $2 
         ORDER BY task_type, created_at DESC`,
        [phoneNumber, date]
      );

      return result.rows;
    } catch (error) {
      console.error('Error getting all tasks by phone and date:', error);
      throw error;
    }
  }

  // Update task status
  async updateTaskStatus(taskId, phoneNumber, newStatus, remarks = '') {
    try {
      const result = await pool.query(
        `UPDATE tasks 
         SET status = $1, remarks = $2, created_at = NOW() 
         WHERE task_id = $3 AND phone_number = $4 
         RETURNING *`,
        [newStatus, remarks, taskId, phoneNumber]
      );

      return result.rows[0];
    } catch (error) {
      console.error('Error updating task status:', error);
      throw error;
    }
  }

  // Check if task ID already exists
  async taskIdExists(taskId) {
    try {
      const result = await pool.query(
        'SELECT id FROM tasks WHERE task_id = $1',
        [taskId]
      );

      return result.rows.length > 0;
    } catch (error) {
      console.error('Error checking task ID existence:', error);
      throw error;
    }
  }

  // Format tasks for display
  formatTasksForDisplay(tasks) {
    if (tasks.length === 0) {
      return 'No tasks found.';
    }

    let message = `Found ${tasks.length} task(s):\n\n`;
    
    tasks.forEach((task, index) => {
      message += `${index + 1}. *Task ID:* ${task.task_id}\n`;
      message += `   *Name:* ${task.task_name}\n`;
      message += `   *Type:* ${task.task_type === 'sprint' ? `Sprint ${task.sprint_number}` : 'Non-Sprint'}\n`;
      message += `   *Status:* ${task.status}\n`;
      message += `   *Date:* ${task.task_date}\n`;
      if (task.remarks) {
        message += `   *Remarks:* ${task.remarks}\n`;
      }
      message += '\n';
    });

    return message.trim();
  }
}

export default new TaskService();