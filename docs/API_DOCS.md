# LensOCR API Documentation

This document outlines the available REST APIs for LensOCR, including Authentication, Jobs, Health, and Admin.

---

## 1. Authentication API

All authentication uses HttpOnly cookies to securely store the JWT. The API natively handles sessions securely without exposing tokens to the client application code.

### `POST /api/auth/login`
Authenticates a user and establishes a session.
- **Auth Required**: No
- **Request Body**:
  ```json
  {
    "email": "user@lensocr.com",
    "password": "securepassword123"
  }
  ```
- **Response** (200 OK):
  ```json
  {
    "success": true,
    "user": {
      "id": 1,
      "email": "user@lensocr.com",
      "role": "Employee",
      "status": "APPROVED"
    }
  }
  ```

### `POST /api/auth/register`
Registers a new user account.
- **Auth Required**: No
- **Request Body**:
  ```json
  {
    "name": "Jane Doe",
    "email": "jane@lensocr.com",
    "password": "securepassword123"
  }
  ```
- **Response** (200 OK):
  ```json
  {
    "success": true,
    "user": { ... }
  }
  ```

### `POST /api/auth/logout`
Terminates the current session and clears cookies.
- **Auth Required**: Yes

---

## 2. Jobs API (Background Processing)

The Job Queue handles asynchronous OCR and Translation tasks.

### `GET /api/v2/jobs`
Fetches all jobs for the currently authenticated user.
- **Auth Required**: Yes
- **Response**:
  ```json
  {
    "success": true,
    "data": {
      "items": [
        {
          "id": "job-123",
          "type": "ocr",
          "status": "processing",
          "progress": 50,
          "progressMessage": "Waiting for vision model...",
          "createdAt": 1700000000,
          "retryCount": 0
        }
      ]
    }
  }
  ```

### `POST /api/v2/jobs/:id/cancel`
Cancels a pending or processing job.
- **Auth Required**: Yes
- **Response**: `{ "success": true }`

### `POST /api/v2/jobs/:id/retry`
Retries a persistently failed job by re-queuing it.
- **Auth Required**: Yes
- **Response**: `{ "success": true }`

---

## 3. Health & Monitoring API

### `GET /api/health`
Returns the operational status and health metrics of the application.
- **Auth Required**: No
- **Response**:
  ```json
  {
    "success": true,
    "data": {
      "status": "healthy",
      "version": "1.0.0",
      "uptime": 3600.5,
      "database": "healthy",
      "queue": "healthy",
      "memory": {
        "rss": 150000000,
        "heapTotal": 100000000,
        "heapUsed": 80000000
      },
      "stats": {
        "activeSessions": 5,
        "activeJobs": 2,
        "pendingJobs": 1,
        "processingJobs": 1
      }
    }
  }
  ```

---

## 4. Admin API

Admin APIs require the user to have the `Admin` role.

### `GET /api/admin/v1/queue`
Retrieves granular metrics and statistics regarding the job queue.
- **Auth Required**: Yes (Admin only)
- **Response**:
  ```json
  {
    "success": true,
    "statusMap": { "pending": 0, "processing": 2, "completed": 10, "failed": 0, "cancelled": 0 },
    "completedToday": 10,
    "failedToday": 0,
    "totalRetries": 2,
    "avgWaitTime": 5,
    "avgProcessingTime": 25,
    "avgOcrTime": 30,
    "avgTranslationTime": 15
  }
  ```

### `GET /api/admin/v1/users`
Fetches a paginated list of all registered users.
- **Auth Required**: Yes (Admin only)
- **Query Params**: `page`, `limit`, `search`, `role`, `status`

### `PUT /api/admin/v1/users/:id/action`
Approves, rejects, disables, or reactivates a user account.
- **Auth Required**: Yes (Admin only)
- **Request Body**: `{ "action": "approve" }`
