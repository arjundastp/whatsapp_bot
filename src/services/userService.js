import { pool } from '../db.js';

class UserService {
  
  // Create or get user
  async createOrGetUser(phoneNumber) {
    try {
      // First try to get existing user
      const existingUser = await pool.query(
        'SELECT * FROM users WHERE phone_number = $1',
        [phoneNumber]
      );

      if (existingUser.rows.length > 0) {
        return existingUser.rows[0];
      }

      // Create new user if doesn't exist
      const newUser = await pool.query(
        'INSERT INTO users (phone_number) VALUES ($1) RETURNING *',
        [phoneNumber]
      );

      return newUser.rows[0];
    } catch (error) {
      console.error('Error creating/getting user:', error);
      throw error;
    }
  }

  // Update user name
  async updateUserName(phoneNumber, name) {
    try {
      const result = await pool.query(
        'UPDATE users SET name = $1 WHERE phone_number = $2 RETURNING *',
        [name, phoneNumber]
      );

      return result.rows[0];
    } catch (error) {
      console.error('Error updating user name:', error);
      throw error;
    }
  }

  // Check if user is new (no name set)
  async isNewUser(phoneNumber) {
    try {
      const result = await pool.query(
        'SELECT name FROM users WHERE phone_number = $1',
        [phoneNumber]
      );

      return !result.rows[0]?.name;
    } catch (error) {
      console.error('Error checking if user is new:', error);
      return true; // Assume new user on error
    }
  }

  // Get user by phone number
  async getUserByPhoneNumber(phoneNumber) {
    try {
      const result = await pool.query(
        'SELECT * FROM users WHERE phone_number = $1',
        [phoneNumber]
      );

      return result.rows[0] || null;
    } catch (error) {
      console.error('Error getting user by phone number:', error);
      throw error;
    }
  }

  // Get all users
  async getAllUsers() {
    try {
      const result = await pool.query('SELECT * FROM users ORDER BY created_at DESC');
      return result.rows;
    } catch (error) {
      console.error('Error getting all users:', error);
      throw error;
    }
  }

  // Save feature idea
  async saveFeatureIdea(phoneNumber, featureIdea, userName = null) {
    try {
      const result = await pool.query(
        'INSERT INTO feature_ideas (phone_number, user_name, feature_idea) VALUES ($1, $2, $3) RETURNING *',
        [phoneNumber, userName, featureIdea]
      );

      console.log(`Feature idea saved from ${userName || phoneNumber}: ${featureIdea}`);
      return result.rows[0];
    } catch (error) {
      console.error('Error saving feature idea:', error);
      throw error;
    }
  }

  // Get all feature ideas (for admin/development purposes)
  async getAllFeatureIdeas() {
    try {
      const result = await pool.query(
        'SELECT * FROM feature_ideas ORDER BY created_at DESC'
      );
      return result.rows;
    } catch (error) {
      console.error('Error getting feature ideas:', error);
      throw error;
    }
  }
}

export default new UserService();