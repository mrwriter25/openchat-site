# OpenChat — Web-based Open Source Messenger

This single-file repo preview contains a minimal, open-source, responsive messaging app built with React (frontend) + Node.js + Express + Socket.IO (backend). It's designed to run cross-device (desktop, mobile) and be easy to extend. License: MIT.

---

## Project structure (single-file preview)

```
openchat/
├─ backend/
│  ├─ package.json
│  └─ server.js
├─ frontend/
│  ├─ package.json
│  ├─ public/index.html
│  └─ src/App.jsx
└─ README.md
```

---

## backend/package.json

```json
{
  "name": "openchat-backend",
  "version": "0.1.0",
  "main": "server.js",
  "license": "MIT",
  "scripts": {
    "start": "node server.js"
  },
  "dependencies": {
    "cors": "^2.8.5",
    "express": "^4.18.2",
    "jsonwebtoken": "^9.0.0",
    "socket.io": "^4.7.2",
    "bcrypt": "^5.1.0",
    "sqlite3": "^5.1.6",
    "better-sqlite3": "^8.4.0"
  }
}
```

---

## backend/server.js

```js
// Minimal Node.js + Express + Socket.IO backend for OpenChat
// NOTE: This is a demo-focused implementation. For production, add rate-limiting, stronger CORS policy, HTTPS, input validation, scaling, and storage hardening.

const express = require('express');
const http = require('http');
const cors = require('cors');
const jwt = require('jsonwebtoken');
const bcrypt = require('bcrypt');
const { Server } = require('socket.io');
const Database = require('better-sqlite3');

const SECRET = process.env.OPENCHAT_JWT_SECRET || 'change-me-to-a-secure-secret';
const PORT = process.env.PORT || 4000;

const app = express();
app.use(cors());
app.use(express.json());

const server = http.createServer(app);
const io = new Server(server, {
  cors: { origin: '*' }
});

// Simple SQLite DB (file: openchat.db)
const db = new Database('openchat.db');

// Create tables if missing
db.prepare(`CREATE TABLE IF NOT EXISTS users (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  username TEXT UNIQUE,
  password_hash TEXT
)`).run();

db.prepare(`CREATE TABLE IF NOT EXISTS messages (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  sender TEXT,
  content TEXT,
  created_at INTEGER
)`).run();

// Register
app.post('/api/register', async (req, res) => {
  const { username, password } = req.body;
  if (!username || !password) return res.status(400).json({ error: 'Missing username or password' });
  const exists = db.prepare('SELECT 1 FROM users WHERE username = ?').get(username);
  if (exists) return res.status(409).json({ error: 'Username taken' });
  const hash = await bcrypt.hash(password, 10);
  db.prepare('INSERT INTO users (username, password_hash) VALUES (?, ?)').run(username, hash);
  return res.json({ ok: true });
});

// Login
app.post('/api/login', async (req, res) => {
  const { username, password } = req.body;
  if (!username || !password) return res.status(400).json({ error: 'Missing username or password' });
  const row = db.prepare('SELECT * FROM users WHERE username = ?').get(username);
  if (!row) return res.status(401).json({ error: 'Invalid credentials' });
  const match = await bcrypt.compare(password, row.password_hash);
  if (!match) return res.status(401).json({ error: 'Invalid credentials' });
  const token = jwt.sign({ username }, SECRET, { expiresIn: '7d' });
  return res.json({ token });
});

// Get recent messages
app.get('/api/messages', (req, res) => {
  const rows = db.prepare('SELECT id, sender, content, created_at FROM messages ORDER BY id DESC LIMIT 200').all();
  res.json(rows.reverse());
});

// Socket auth middleware (simple token-based)
io.use((socket, next) => {
  const token = socket.handshake.auth && socket.handshake.auth.token;
  if (!token) return next(new Error('Authentication error'));
  try {
    const payload = jwt.verify(token, SECRET);
    socket.username = payload.username;
    next();
  } catch (e) {
    next(new Error('Authentication error'));
  }
});

io.on('connection', (socket) => {
  console.log('user connected', socket.username);

  socket.on('send_message', (data) => {
    const content = String(data.content).slice(0, 2000);
    const sender = socket.username;
    const created_at = Date.now();
    db.prepare('INSERT INTO messages (sender, content, created_at) VALUES (?, ?, ?)').run(sender, content, created_at);
    const msg = { sender, content, created_at };
    io.emit('new_message', msg);
  });

  socket.on('disconnect', () => {
    console.log('user disconnected', socket.username);
  });
});

server.listen(PORT, () => console.log(`OpenChat server listening on ${PORT}`));
```

---

## frontend/package.json

```json
{
  "name": "openchat-frontend",
  "version": "0.1.0",
  "private": true,
  "dependencies": {
    "react": "18.2.0",
    "react-dom": "18.2.0",
    "socket.io-client": "^4.7.2"
  },
  "scripts": {
    "start": "parcel public/index.html --port 3000",
    "build": "parcel build public/index.html --dist-dir build"
  }
}
```

Note: you can use Vite/CRA; for simplicity this example assumes Parcel bundler (zero-config).

---

## frontend/public/index.html

```html
<!doctype html>
<html>
  <head>
    <meta charset="utf-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1" />
    <title>OpenChat</title>
  </head>
  <body>
    <div id="root"></div>
    <script type="module" src="/src/App.jsx"></script>
  </body>
</html>
```

---

## frontend/src/App.jsx

```jsx
import React, { useEffect, useState, useRef } from 'react';
import { createRoot } from 'react-dom/client';
import { io } from 'socket.io-client';

const API = (import.meta.env.VITE_API_URL) || 'http://localhost:4000';

function Login({ onToken }) {
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [mode, setMode] = useState('login');
  const [err, setErr] = useState(null);

  async function submit(e){
    e.preventDefault();
    try{
      const url = `${API}/api/${mode}`;
      const res = await fetch(url, { method: 'POST', headers: {'Content-Type':'application/json'}, body: JSON.stringify({ username, password }) });
      const j = await res.json();
      if(!res.ok) throw new Error(j.error || 'Error');
      if(mode === 'login') onToken(j.token);
      else { setMode('login'); alert('Registered. Now log in.'); }
    }catch(e){ setErr(e.message); }
  }

  return (
    <div style={{maxWidth:420, margin:'40px auto', padding:20}}>
      <h2>OpenChat</h2>
      <form onSubmit={submit}>
        <div><input placeholder="Username" value={username} onChange={e=>setUsername(e.target.value)} required/></div>
        <div><input placeholder="Password" value={password} onChange={e=>setPassword(e.target.value)} type="password" required/></div>
        <div style={{marginTop:10}}>
          <button type="submit">{mode==='login'? 'Log in' : 'Register'}</button>
          <button type="button" onClick={()=>setMode(mode==='login'?'register':'login')} style={{marginLeft:8}}>{mode==='login'?'Switch to register':'Switch to login'}</button>
        </div>
        {err && <div style={{color:'red',marginTop:8}}>{err}</div>}
      </form>
    </div>
  );
}

function Chat({ token, onLogout }){
  const [messages, setMessages] = useState([]);
  const [input, setInput] = useState('');
  const socketRef = useRef(null);
  const listRef = useRef();

  useEffect(()=>{
    fetch(`${API}/api/messages`).then(r=>r.json()).then(setMessages);

    const socket = io(API, { auth: { token } });
    socketRef.current = socket;

    socket.on('connect_error', (err)=>{ console.error('Socket error', err); });
    socket.on('new_message', (m)=> setMessages(prev=>[...prev, m]));

    return ()=> socket.disconnect();
  }, [token]);

  useEffect(()=>{ if(listRef.current) listRef.current.scrollTop = listRef.current.scrollHeight; }, [messages]);

  function send(){
    if(!input.trim()) return;
    socketRef.current.emit('send_message', { content: input.trim() });
    setInput('');
  }

  return (
    <div style={{display:'flex',flexDirection:'column',height:'100vh'}}>
      <header style={{padding:10, borderBottom:'1px solid #eee', display:'flex', justifyContent:'space-between'}}>
        <div>OpenChat</div>
        <div><button onClick={onLogout}>Logout</button></div>
      </header>
      <main style={{flex:1, overflow:'hidden', display:'flex', flexDirection:'column'}}>
        <div ref={listRef} style={{flex:1, overflowY:'auto', padding:12}}>
          {messages.map((m, i)=> (
            <div key={i} style={{marginBottom:8}}>
              <strong>{m.sender}</strong>: <span>{m.content}</span>
              <div style={{fontSize:12,color:'#777'}}>{new Date(m.created_at).toLocaleTimeString()}</div>
            </div>
          ))}
        </div>
        <footer style={{padding:10, borderTop:'1px solid #eee', display:'flex'}}>
          <input value={input} onChange={e=>setInput(e.target.value)} onKeyDown={e=>e.key==='Enter' && send()} style={{flex:1, padding:8}} placeholder="Type a message" />
          <button onClick={send} style={{marginLeft:8}}>Send</button>
        </footer>
      </main>
    </div>
  );
}

function App(){
  const [token, setToken] = useState(localStorage.getItem('openchat_token'));
  useEffect(()=>{ if(token) localStorage.setItem('openchat_token', token); else localStorage.removeItem('openchat_token'); }, [token]);
  if(!token) return <Login onToken={setToken} />;
  return <Chat token={token} onLogout={()=>setToken(null)} />;
}

const root = createRoot(document.getElementById('root'));
root.render(<App />);
```

---

## README.md (usage)

```
# OpenChat (demo)

## Requirements
- Node.js 16+
- npm or yarn

## Run backend
cd backend
npm install
node server.js

## Run frontend
cd frontend
npm install
npm start

Open http://localhost:3000 and http://localhost:4000

Notes: This is a demo. For production, enable HTTPS, use a robust DB (Postgres/Mongo), add input sanitization, server-side rate limits, CORS specific origins, and consider end-to-end encryption for private chats.

License: MIT
```

---

## Suggestions for improvements
- Add rooms / private 1:1 chats
- Use end-to-end encryption (e.g. Olm/Megolm or libsodium) for message content
- File uploads using S3 presigned URLs
- Push notifications / PWA and service workers
- OAuth (Google, Apple) login options
- Deploy: Docker + Docker Compose, or deploy frontend to Netlify/Vercel and backend to Heroku/Render/DigitalOcean

---

MIT License

```text
Copyright (c) 2025 OpenChat

Permission is hereby granted, free of charge, to any person obtaining a copy
of this software and associated documentation files (the "Software"), to deal
in the Software without restriction, including without limitation the rights
to use, copy, modify, merge, publish, distribute, sublicense, and/or sell
copies of the Software, and to permit persons to whom the Software is
furnished to do so, subject to the following conditions:

THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN
THE SOFTWARE.
```

---

Enjoy! Open the file to see code, run instructions, and start hacking. Feel free to ask for features (E2EE, rooms, moderation tools, deploy scripts, Docker Compose, CI integration).