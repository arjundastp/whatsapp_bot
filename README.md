# WhatsApp Bot - Production Ready

A production-ready WhatsApp bot built with Node.js, Express, and PostgreSQL that helps manage work-related tasks and updates.

## Features

- **Interactive Menu System**: Easy-to-use button-based interface
- **Task Management**: Create, view, and update daily work tasks
- **Sprint Tracking**: Organize tasks by sprint numbers
- **Status Updates**: Track task progress with custom statuses
- **Date-based Queries**: View tasks by specific dates
- **User Management**: Automatic user registration via phone numbers

## Bot Commands

### Main Menu
- **Work Related**: Access task management features
- **Casual Notes**: Coming soon feature

### Work Menu
1. **View Daily Updates**: See tasks for a specific date
2. **View Sprint Updates**: See all tasks for a sprint
3. **Add Daily Update**: Create new tasks
4. **Update Task Status**: Change status of existing tasks

## Tech Stack

- **Backend**: Node.js with Express
- **Database**: PostgreSQL
- **WhatsApp API**: Meta WhatsApp Cloud API
- **Deployment**: Railway
- **Architecture**: ES Modules with modular structure

## Project Structure

```
src/
├── controllers/
│   └── webhookController.js    # Main bot logic and conversation flow
├── services/
│   ├── whatsappService.js     # WhatsApp API integration
│   ├── taskService.js         # Task database operations
│   └── userService.js         # User management
├── routes/
│   └── index.js               # API routes
├── db.js                      # Database connection and setup
└── server.js                  # Main server file
```

## Installation

1. **Clone the repository**
   ```bash
   git clone <repository-url>
   cd whatsapp_bot
   ```

2. **Install dependencies**
   ```bash
   npm install
   ```

3. **Set up environment variables**
   
   Copy `.env` file and update with your values:
   ```env
   PORT=3000
   WHATSAPP_TOKEN=your_whatsapp_cloud_api_token
   VERIFY_TOKEN=your_webhook_verify_token
   DATABASE_URL=your_postgresql_connection_string
   ```

4. **Run locally**
   ```bash
   npm start
   # or for development with auto-reload
   npm run dev
   ```

## Environment Variables

| Variable | Description | Required |
|----------|-------------|----------|
| `PORT` | Server port (default: 3000) | No |
| `WHATSAPP_TOKEN` | WhatsApp Cloud API access token | Yes |
| `VERIFY_TOKEN` | Webhook verification token | Yes |
| `DATABASE_URL` | PostgreSQL connection string | Yes |

## WhatsApp Cloud API Setup

1. **Create a Meta Developer Account**
   - Go to [Meta for Developers](https://developers.facebook.com)
   - Create a new app and enable WhatsApp Business API

2. **Get Your Credentials**
   - **Phone Number ID**: Already configured in the code (`904676759405247`)
   - **Access Token**: Copy from your app dashboard to `WHATSAPP_TOKEN`
   - **Verify Token**: Create a secure string for `VERIFY_TOKEN`

3. **Configure Webhook**
   - URL: `https://your-domain.com/webhook`
   - Verify Token: Same as your `VERIFY_TOKEN`
   - Subscribe to: `messages`

## Database Schema

### Users Table
```sql
CREATE TABLE users (
  id SERIAL PRIMARY KEY,
  phone_number VARCHAR(20) UNIQUE NOT NULL,
  created_at TIMESTAMP DEFAULT NOW()
);
```

### Tasks Table
```sql
CREATE TABLE tasks (
  id SERIAL PRIMARY KEY,
  task_id VARCHAR(50) UNIQUE NOT NULL,
  phone_number VARCHAR(20) NOT NULL,
  sprint_number INT NOT NULL,
  task_name TEXT NOT NULL,
  status VARCHAR(50) DEFAULT 'Not Started',
  remarks TEXT,
  task_date DATE NOT NULL,
  created_at TIMESTAMP DEFAULT NOW(),
  FOREIGN KEY (phone_number) REFERENCES users(phone_number)
);
```

## Deployment on Railway

1. **Install Railway CLI**
   ```bash
   npm install -g @railway/cli
   ```

2. **Login to Railway**
   ```bash
   railway login
   ```

3. **Initialize and Deploy**
   ```bash
   railway init
   railway add postgresql
   railway deploy
   ```

4. **Set Environment Variables**
   ```bash
   railway variables set WHATSAPP_TOKEN=your_token
   railway variables set VERIFY_TOKEN=your_verify_token
   ```

5. **Get Your Domain**
   ```bash
   railway status
   ```

## API Endpoints

- `GET /` - API information
- `GET /health` - Health check
- `GET /webhook` - WhatsApp webhook verification
- `POST /webhook` - WhatsApp message webhook

## Usage Flow

1. **User sends any message to the bot**
2. **Bot responds with main menu buttons**
3. **User selects "Work Related"**
4. **Bot shows work menu options**
5. **User can then:**
   - View daily updates by entering a date
   - View sprint updates by entering sprint number
   - Add new tasks with sprint, date, name, and ID
   - Update task status by searching task ID/name

## Error Handling

- All database operations are wrapped in try-catch blocks
- User input validation for dates and numbers
- Graceful error messages sent to users
- Comprehensive logging for debugging
- Automatic fallback to main menu on errors

## Development

```bash
# Install dependencies
npm install

# Run with auto-reload
npm run dev

# Run production
npm start
```

## Production Considerations

- **Security**: Environment variables for all secrets
- **Logging**: Comprehensive error and request logging
- **Database**: Connection pooling with pg library
- **Error Handling**: Graceful error recovery
- **Validation**: Input validation for all user inputs
- **Scalability**: Stateless design (user conversation state in memory)

## Contributing

1. Fork the repository
2. Create a feature branch
3. Make your changes
4. Test thoroughly
5. Submit a pull request

## License

MIT License - see LICENSE file for details

## Support

For issues and questions:
1. Check the logs for error messages
2. Verify environment variables are set correctly
3. Ensure database connection is working
4. Test webhook URL is accessible from WhatsApp servers

## TODO / Future Enhancements

- [ ] Add Redis for conversation state persistence
- [ ] Implement user authentication
- [ ] Add task attachments
- [ ] Email notifications
- [ ] Task reminders
- [ ] Analytics dashboard
- [ ] Multi-language support