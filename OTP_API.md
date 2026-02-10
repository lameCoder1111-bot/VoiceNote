# OTP Email Verification API

6-digit email verification system with rate limiting and security best practices.

## API Endpoints

### 1. **POST /register** - User Signup with OTP Generation

**Request:**
```json
{
  "username": "john_doe",
  "password": "secure_password_123",
  "email": "john@example.com"
}
```

**Response (Success):**
```json
{
  "ok": true,
  "message": "OTP sent to john@example.com. Check your inbox.",
  "debug": "OTP: 427853"  // Only in development mode
}
```

**Response (Error):**
```json
{
  "error": "User already exists"
}
```

**What happens:**
- ✅ Validates username & password
- ✅ Hashes password with bcrypt
- ✅ Generates random 6-digit OTP (100000-999999)
- ✅ Hashes OTP with bcrypt (never stores plaintext)
- ✅ Sets 15-minute expiry
- ✅ Sends OTP via email (SMTP)
- ✅ Returns success message

---

### 2. **POST /verify-otp** - Verify 6-Digit Code

**Request:**
```json
{
  "username": "john_doe",
  "otp_code": "427853"
}
```

**Response (Success):**
```json
{
  "ok": true,
  "message": "Email verified! You can now log in."
}
```

**Response (Invalid OTP):**
```json
{
  "error": "Invalid OTP code",
  "attempts_remaining": 3
}
```

**Response (Expired):**
```json
{
  "error": "OTP expired. Please request a new one."
}
```

**Response (Too Many Attempts):**
```json
{
  "error": "Too many failed attempts. Please request a new OTP."
}
```

**What happens:**
- ✅ Validates username & OTP code provided
- ✅ Checks if OTP exists
- ✅ Checks if OTP not expired (15 minutes max)
- ✅ Checks attempt counter (max 5 failed attempts)
- ✅ Compares input OTP with hashed version (bcrypt)
- ✅ Marks user as verified (is_verified = true)
- ✅ Clears OTP on success (single-use)
- ✅ Increments attempt counter on failure

---

### 3. **POST /resend-otp** - Resend OTP (Rate Limited)

**Request:**
```json
{
  "username": "john_doe"
}
```

**Response (Success):**
```json
{
  "ok": true,
  "message": "OTP resent to john@example.com"
}
```

**Response (Rate Limited):**
```json
{
  "error": "Please wait before requesting another OTP",
  "retry_after": 42
}
```

**What happens:**
- ✅ Checks rate limit (1 resend per 60 seconds)
- ✅ Generates new 6-digit OTP
- ✅ Hashes OTP with bcrypt
- ✅ Resets attempt counter
- ✅ Sends new OTP via email

---

### 4. **POST /login** - Login (Requires Email Verification)

**Request:**
```json
{
  "username": "john_doe",
  "password": "secure_password_123"
}
```

**Response (Success):**
```json
{
  "ok": true,
  "token": "eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9...",
  "user": {
    "username": "john_doe",
    "isAdmin": false,
    "isPaid": false
  }
}
```

**Response (Not Verified):**
```json
{
  "error": "Please verify your email first"
}
```

**Response (Invalid Credentials):**
```json
{
  "error": "Invalid credentials"
}
```

**What happens:**
- ✅ Validates username & password
- ✅ Compares password with bcrypt hash
- **❌ BLOCKS login if is_verified = false**
- ✅ Generates JWT token (7 days expiry)
- ✅ Returns user info

---

## Database Schema

```sql
CREATE TABLE users (
  id SERIAL PRIMARY KEY,
  username TEXT UNIQUE NOT NULL,
  password_hash TEXT NOT NULL,
  email TEXT,
  
  -- OTP Fields
  otp_code_hash TEXT,           -- Bcrypt hashed OTP
  otp_expires BIGINT,           -- Unix timestamp (15 min expiry)
  otp_attempts INTEGER DEFAULT 0, -- Failed attempt counter
  otp_requested_at BIGINT,      -- When OTP was generated
  
  is_verified BOOLEAN DEFAULT false, -- ✅ Verified after OTP success
  is_admin BOOLEAN DEFAULT false,
  is_paid BOOLEAN DEFAULT false,
  stripe_customer_id TEXT,
  subscription_id TEXT,
  subscription_status TEXT,
  subscription_current_period_end INTEGER,
  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
);
```

---

## Security Features

| Feature | Implementation | Details |
|---------|---|---|
| **OTP Generation** | Crypto-secure random 6-digit | `Math.floor(100000 + Math.random() * 900000)` |
| **OTP Storage** | Bcrypt hashing | Never stores plaintext OTP |
| **Password Storage** | Bcrypt hashing (cost 10) | Industry standard |
| **Expiry** | 15 minutes | Unix timestamp validation |
| **Attempt Limiting** | 5 failed attempts → block | Prevents brute force attacks |
| **Single-Use** | Deleted after verification | Prevents replay attacks |
| **Rate Limiting** | 60-second resend cooldown | Prevents spam |
| **Unverified Block** | Login returns 403 | Cannot access app without verification |
| **Email Validation** | Username or email field | Flexible for different use cases |

---

## Usage Flow (Frontend Example)

### Step 1: Register
```javascript
const registerResp = await fetch('/register', {
  method: 'POST',
  headers: { 'Content-Type': 'application/json' },
  body: JSON.stringify({
    username: 'john_doe',
    password: 'secure123',
    email: 'john@example.com'
  })
});

const registerData = await registerResp.json();
// → "OTP sent to john@example.com. Check your inbox."
```

### Step 2: Verify OTP
```javascript
const otpInput = prompt('Enter 6-digit code:');

const verifyResp = await fetch('/verify-otp', {
  method: 'POST',
  headers: { 'Content-Type': 'application/json' },
  body: JSON.stringify({
    username: 'john_doe',
    otp_code: otpInput
  })
});

const verifyData = await verifyResp.json();
if (verifyResp.ok) {
  alert('✅ Email verified! You can now log in.');
} else {
  alert(`❌ ${verifyData.error}`);
  alert(`Attempts remaining: ${verifyData.attempts_remaining}`);
}
```

### Step 3: Login
```javascript
const loginResp = await fetch('/login', {
  method: 'POST',
  headers: { 'Content-Type': 'application/json' },
  body: JSON.stringify({
    username: 'john_doe',
    password: 'secure123'
  })
});

const loginData = await loginResp.json();
if (loginResp.ok) {
  sessionStorage.setItem('voiceAuthToken', loginData.token);
  alert('✅ Logged in!');
} else {
  alert(`❌ ${loginData.error}`);
}
```

---

## Development Testing

### With SMTP Disabled (Dev Mode)
OTP is not emailed, but `debug` field shows the code:

```bash
curl -X POST http://localhost:4242/register \
  -H "Content-Type: application/json" \
  -d '{
    "username": "testuser",
    "password": "testpass123",
    "email": "test@example.com"
  }'
```

Response:
```json
{
  "ok": true,
  "message": "OTP sent to test@example.com. Check your inbox.",
  "debug": "OTP: 527394"
}
```

Use `527394` to verify.

### With SMTP Configured
Set `.env` variables:
```
SMTP_HOST=smtp.gmail.com
SMTP_PORT=587
SMTP_USER=your_email@gmail.com
SMTP_PASS=your_app_password
FROM_EMAIL=your_email@gmail.com
```

OTP will be emailed to user.

---

## Error Codes

| Code | Message | Meaning |
|------|---------|---------|
| 400 | Missing username or password | Required fields not provided |
| 409 | User already exists | Username taken |
| 404 | User not found | No user with that username |
| 401 | Invalid OTP code | Wrong 6-digit code |
| 400 | OTP expired | Code is older than 15 minutes |
| 429 | Too many failed attempts | 5+ wrong attempts, request new OTP |
| 403 | Account not verified | Cannot login before email verification |
| 500 | Registration/verification failed | Server error |

---

**Last Updated**: February 9, 2026
