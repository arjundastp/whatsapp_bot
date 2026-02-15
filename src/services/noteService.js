import { pool } from '../db.js';

class NoteService {
  // Create a new note
  async createNote(phoneNumber, userName, noteContent, noteDate) {
    try {
      // Generate unique note ID
      const noteId = `note_${phoneNumber}_${noteDate.replace(/-/g, '')}_${Date.now()}`;
      
      const result = await pool.query(
        `INSERT INTO notes (note_id, phone_number, user_name, note_content, note_date) 
         VALUES ($1, $2, $3, $4, $5) RETURNING *`,
        [noteId, phoneNumber, userName, noteContent, noteDate]
      );

      return result.rows[0];
    } catch (error) {
      console.error('Error creating note:', error);
      throw error;
    }
  }

  // Get notes by phone number and date
  async getNotesByPhoneAndDate(phoneNumber, date) {
    try {
      const result = await pool.query(
        `SELECT * FROM notes 
         WHERE phone_number = $1 AND note_date = $2 
         ORDER BY created_at DESC`,
        [phoneNumber, date]
      );

      return result.rows;
    } catch (error) {
      console.error('Error getting notes by phone and date:', error);
      throw error;
    }
  }

  // Get notes by date range
  async getNotesByDateRange(phoneNumber, startDate, endDate) {
    try {
      const result = await pool.query(
        `SELECT * FROM notes 
         WHERE phone_number = $1 AND note_date BETWEEN $2 AND $3 
         ORDER BY note_date DESC, created_at DESC`,
        [phoneNumber, startDate, endDate]
      );

      return result.rows;
    } catch (error) {
      console.error('Error getting notes by date range:', error);
      throw error;
    }
  }

  // Get all notes for a user (last 30 days)
  async getRecentNotes(phoneNumber, limit = 10) {
    try {
      const result = await pool.query(
        `SELECT * FROM notes 
         WHERE phone_number = $1 
         ORDER BY note_date DESC, created_at DESC 
         LIMIT $2`,
        [phoneNumber, limit]
      );

      return result.rows;
    } catch (error) {
      console.error('Error getting recent notes:', error);
      throw error;
    }
  }

  // Update note content
  async updateNote(noteId, phoneNumber, newContent) {
    try {
      const result = await pool.query(
        `UPDATE notes 
         SET note_content = $1 
         WHERE note_id = $2 AND phone_number = $3 
         RETURNING *`,
        [newContent, noteId, phoneNumber]
      );

      return result.rows[0];
    } catch (error) {
      console.error('Error updating note:', error);
      throw error;
    }
  }

  // Delete a note
  async deleteNote(noteId, phoneNumber) {
    try {
      const result = await pool.query(
        'DELETE FROM notes WHERE note_id = $1 AND phone_number = $2 RETURNING *',
        [noteId, phoneNumber]
      );

      return result.rows[0];
    } catch (error) {
      console.error('Error deleting note:', error);
      throw error;
    }
  }

  // Format notes for display
  formatNotesForDisplay(notes) {
    if (!notes || notes.length === 0) {
      return '📝 No notes found for the selected date(s).';
    }

    let message = '';
    let currentDate = '';

    notes.forEach((note, index) => {
      const noteDate = note.note_date.toISOString().split('T')[0];
      
      // Add date header if different from previous note
      if (noteDate !== currentDate) {
        if (currentDate !== '') message += '\n'; // Add spacing between dates
        message += `📅 *${noteDate}*\n`;
        currentDate = noteDate;
      }

      const timeCreated = new Date(note.created_at).toLocaleTimeString('en-US', { 
        hour: '2-digit', 
        minute: '2-digit',
        hour12: true 
      });

      message += `📝 *Note ${index + 1}* (${timeCreated})\n`;
      message += `${note.note_content}\n\n`;
    });

    return message.trim();
  }

  // Get notes count for a user
  async getNotesCount(phoneNumber) {
    try {
      const result = await pool.query(
        'SELECT COUNT(*) as count FROM notes WHERE phone_number = $1',
        [phoneNumber]
      );

      return parseInt(result.rows[0].count);
    } catch (error) {
      console.error('Error getting notes count:', error);
      return 0;
    }
  }
}

export default new NoteService();