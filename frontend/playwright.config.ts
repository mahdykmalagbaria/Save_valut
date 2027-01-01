import { defineConfig } from '@playwright/test'

const baseURL = 'http://127.0.0.1:5174'
const server = process.env.E2E_PREVIEW === '1' ? 'preview' : 'dev'
const api = 'http://127.0.0.1:8011'
const python = process.env.E2E_PYTHON || '.venv/bin/python'
const manage = python + ' manage.py'

export default defineConfig({
  testDir: './e2e',
  workers: 1,
  use: { baseURL, launchOptions: { executablePath: process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE }, reducedMotion: 'reduce', screenshot: 'only-on-failure' },
  expect: { timeout: 10000 },
  webServer: [
    {
      cwd: '../backend',
      command: [manage + ' migrate --noinput', manage + ' seed_demo', manage + ' runserver 127.0.0.1:8011 --noreload'].join(' && '),
      env: {
        PGDATABASE: 'savevault_e2e', DJANGO_DEBUG: '1', FRONTEND_URL: baseURL, DEMO_ENABLED: '1',
        GOOGLE_CLIENT_ID: '', OPENAI_API_KEY: '', REDIS_URL: '', EMAIL_BACKEND: 'django.core.mail.backends.locmem.EmailBackend',
      },
      url: api + '/api/health/',
    },
    {
      command: 'npm run ' + server + ' -- --host 127.0.0.1 --port 5174 --strictPort',
      env: { API_PROXY: api },
      url: baseURL,
    },
  ],
})
