/**
 * PM2 Ecosystem — HUSSIO ERP 24/7
 * Khởi động: pm2 start ecosystem.config.cjs
 * Auto-start khi Windows boot: pm2 startup && pm2 save
 */
module.exports = {
  apps: [
    {
      name: 'hussio-backend',
      cwd: 'D:\\Du_An\\hussio-erp-agent\\backend',
      script: 'npm',
      args: 'run dev',
      shell: true,
      watch: false,
      autorestart: true,
      max_restarts: 10,
      min_uptime: '30s',
      restart_delay: 5000,
      env: { NODE_ENV: 'development', PORT: '3001' },
      error_file: 'D:\\Du_An\\hussio-erp-agent\\logs\\backend-err.log',
      out_file:   'D:\\Du_An\\hussio-erp-agent\\logs\\backend-out.log',
      log_date_format: 'YYYY-MM-DD HH:mm:ss',
    },
    {
      name: 'hussio-frontend',
      cwd: 'D:\\Du_An\\hussio-erp-agent\\frontend',
      script: 'npm',
      args: 'run dev',
      shell: true,
      watch: false,
      autorestart: true,
      max_restarts: 10,
      min_uptime: '30s',
      restart_delay: 5000,
      env: { NODE_ENV: 'development', PORT: '3000' },
      error_file: 'D:\\Du_An\\hussio-erp-agent\\logs\\frontend-err.log',
      out_file:   'D:\\Du_An\\hussio-erp-agent\\logs\\frontend-out.log',
      log_date_format: 'YYYY-MM-DD HH:mm:ss',
    },
  ],
};
