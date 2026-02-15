import fs from 'fs';
import path from 'path';
import PDFKit from 'pdfkit';
import { fileURLToPath } from 'url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

class FileService {
  constructor() {
    // Create temp directory if it doesn't exist
    this.tempDir = path.join(__dirname, '../../temp');
    if (!fs.existsSync(this.tempDir)) {
      fs.mkdirSync(this.tempDir, { recursive: true });
    }
  }

  // Generate CSV file for tasks
  async generateCSVFile(tasks, sprintNumber) {
    const timestamp = Date.now();
    const filename = `sprint_${sprintNumber}_data.csv`; // Clear naming for CSV data
    const filePath = path.join(this.tempDir, `sprint_${sprintNumber}_export_${timestamp}.csv`);

    // Create CSV content with proper formatting
    const header = 'Task ID,Task Name,Status,Date,Remarks,Created At\n';
    const rows = tasks.map(task => {
      const formattedDate = new Date(task.task_date).toLocaleDateString('en-US');
      const formattedCreatedAt = new Date(task.created_at).toLocaleString('en-US');
      
      return [
        `"${task.task_id}"`,
        `"${task.task_name.replace(/"/g, '""')}"`, // Escape quotes
        `"${task.status}"`,
        `"${formattedDate}"`,
        `"${(task.remarks || '').replace(/"/g, '""')}"`, // Escape quotes  
        `"${formattedCreatedAt}"`
      ].join(',');
    }).join('\n');

    const csvContent = header + rows;
    
    // Write file
    await fs.promises.writeFile(filePath, csvContent, 'utf-8');
    
    return {
      path: filePath,
      filename: filename,
      size: fs.statSync(filePath).size
    };
  }

  // Generate PDF file for tasks
  async generatePDFFile(tasks, sprintNumber) {
    const timestamp = Date.now();
    const filename = `sprint_${sprintNumber}_report_${timestamp}.pdf`;
    const filePath = path.join(this.tempDir, filename);

    return new Promise((resolve, reject) => {
      try {
        const doc = new PDFKit();
        
        // Pipe to file
        const stream = fs.createWriteStream(filePath);
        doc.pipe(stream);

        // Add title
        doc.fontSize(20)
           .text(`Sprint ${sprintNumber} Report`, { align: 'center' });

        doc.moveDown();

        // Add generation info
        doc.fontSize(10)
           .text(`Generated: ${new Date().toLocaleString()}`, { align: 'right' })
           .text(`Total Tasks: ${tasks.length}`, { align: 'right' });

        doc.moveDown();

        // Add status summary
        const statusCounts = tasks.reduce((acc, task) => {
          acc[task.status] = (acc[task.status] || 0) + 1;
          return acc;
        }, {});

        doc.fontSize(14)
           .text('Status Summary:');

        doc.fontSize(10);

        Object.entries(statusCounts).forEach(([status, count]) => {
          const percentage = ((count / tasks.length) * 100).toFixed(1);
          doc.text(`• ${status}: ${count} tasks (${percentage}%)`);
        });

        doc.moveDown();

        // Add tasks table
        doc.fontSize(14)
           .text('Task Details:');

        doc.moveDown();

        // Table configuration
        const tableTop = doc.y;
        const startX = 50;
        const colWidths = [40, 80, 120, 80, 80, 180]; // S.No, Task ID, Task Name, Status, Date, Remarks
        const rowHeight = 30;
        let currentY = tableTop;

        // Draw table header
        doc.fontSize(10)
           .fillColor('#000000');

        const headers = ['S.No', 'Task ID', 'Task Name', 'Status', 'Date', 'Remarks'];
        let currentX = startX;

        // Header background
        doc.rect(startX, currentY, colWidths.reduce((sum, width) => sum + width, 0), 25)
           .fillAndStroke('#f0f0f0', '#000000');

        // Header text
        headers.forEach((header, i) => {
          doc.fillColor('#000000')
             .fontSize(9)
             .text(header, currentX + 5, currentY + 8, {
               width: colWidths[i] - 10,
               align: 'left'
             });
          currentX += colWidths[i];
        });

        currentY += 25;

        // Draw table rows
        tasks.forEach((task, index) => {
          // Check if we need a new page
          if (currentY > 720) {
            doc.addPage();
            currentY = 50;
            
            // Redraw header on new page
            currentX = startX;
            doc.rect(startX, currentY, colWidths.reduce((sum, width) => sum + width, 0), 25)
               .fillAndStroke('#f0f0f0', '#000000');

            headers.forEach((header, i) => {
              doc.fillColor('#000000')
                 .fontSize(9)
                 .text(header, currentX + 5, currentY + 8, {
                   width: colWidths[i] - 10,
                   align: 'left'
                 });
              currentX += colWidths[i];
            });
            currentY += 25;
          }

          // Row background (alternating colors)
          const rowColor = index % 2 === 0 ? '#ffffff' : '#f9f9f9';
          const cellHeight = Math.max(rowHeight, this.getTextHeight(task.task_name, colWidths[2] - 10) + 10);

          doc.rect(startX, currentY, colWidths.reduce((sum, width) => sum + width, 0), cellHeight)
             .fillAndStroke(rowColor, '#cccccc');

          // Row data
          currentX = startX;
          const rowData = [
            (index + 1).toString(),
            task.task_id,
            task.task_name,
            task.status,
            new Date(task.task_date).toLocaleDateString(),
            task.remarks || '-'
          ];

          rowData.forEach((text, i) => {
            doc.fillColor('#000000')
               .fontSize(8)
               .text(text, currentX + 5, currentY + 8, {
                 width: colWidths[i] - 10,
                 align: 'left',
                 ellipsis: true
               });
            currentX += colWidths[i];
          });

          currentY += cellHeight;
        });

        // Add footer
        doc.fontSize(8)
           .text('Generated by Deun Daily Tracker', 50, doc.page.height - 50, { align: 'center' });

        // Finalize PDF
        doc.end();

        // Handle completion
        stream.on('finish', () => {
          resolve({
            path: filePath,
            filename: filename,
            size: fs.statSync(filePath).size
          });
        });

        stream.on('error', reject);
        doc.on('error', reject);

      } catch (error) {
        reject(error);
      }
    });
  }

  // Clean up temporary files
  async cleanupFile(filePath) {
    try {
      if (fs.existsSync(filePath)) {
        await fs.promises.unlink(filePath);
        console.log(`Cleaned up temp file: ${filePath}`);
      }
    } catch (error) {
      console.error('Error cleaning up file:', error);
    }
  }

  // Clean up old temporary files (older than 1 hour)
  async cleanupOldFiles() {
    try {
      const files = await fs.promises.readdir(this.tempDir);
      const now = Date.now();
      const oneHour = 60 * 60 * 1000;

      for (const file of files) {
        const filePath = path.join(this.tempDir, file);
        const stats = await fs.promises.stat(filePath);
        
        if (now - stats.mtime.getTime() > oneHour) {
          await this.cleanupFile(filePath);
        }
      }
    } catch (error) {
      console.error('Error cleaning up old files:', error);
    }
  }

  // Helper method to calculate text height for table cells
  getTextHeight(text, width, fontSize = 8) {
    if (!text) return 20;
    
    const wordsPerLine = Math.floor(width / (fontSize * 0.6)); // Rough estimation
    const words = text.toString().split(' ');
    const lines = Math.ceil(words.length / wordsPerLine);
    
    return Math.max(20, lines * fontSize + 10);
  }
}

export default new FileService();