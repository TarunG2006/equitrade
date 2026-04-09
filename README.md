# EquiTrade

EquiTrade is a full-stack paper trading platform that simulates core exchange behavior with  pricing, queued order execution, and wallet settlement.Basically its a order matching engine


## Key features
- Real-time UX with Socket.IO for prices, order book updates, and user events
- Asynchronous order pipeline using BullMQ + Redis
- Separate API and worker services to model scalable backend architecture
- Wallet and holdings accounting tied to trade lifecycle
- Clean service split: frontend, server, and background processor

## Product Snapshot

- Auth: register, login, and protected user profile
- Markets: live asset prices and 24h stats
- Trading: market and limit orders, cancellations, open order book
- Portfolio: balance, locked funds, holdings, and performance metrics

## Architecture

```text
equitrade/
	client/        React + Vite frontend
	server/        Express API + Socket server + queue producer
	worker/        BullMQ consumer for matching and settlement
	docker-compose.yml
```

## Tech Stack

### Frontend

- React 19
- Vite
- Tailwind CSS
- Axios
- Socket.IO Client
- Recharts

### Backend

- Node.js + Express
- MongoDB + Mongoose
- Redis + BullMQ
- Socket.IO
- JWT authentication

### Tooling

- Nodemon
- ESLint
- Jest + Supertest (configured)
- Docker Compose

## Engineering Highlights

- Designed a distributed trade flow where the API enqueues work and a separate worker performs matching and settlement.
- Implemented event-driven updates so market and user state changes are pushed in near real time.
- Added protected route boundaries and token-based access control for account and wallet endpoints.
- Structured code into routes, controllers, models, sockets, queue modules, and processors for maintainability.

## API Overview

Base URL: `http://localhost:5000/api`

### Auth

- `POST /auth/register`
- `POST /auth/login`
- `GET /auth/me` (protected)

### Assets

- `GET /assets`
- `GET /assets/:symbol`
- `POST /assets/admin/seed` (protected, admin)

### Orders

- `GET /orders/book/:assetId` (public)
- `POST /orders` (protected)
- `GET /orders` (protected)
- `GET /orders/:id` (protected)
- `PATCH /orders/:id/cancel` (protected)

### Wallet

- `GET /wallet` (protected)

## Real-Time Events

Client emits:

- `join_user`
- `join-asset`
- `leave-asset`
- `request_all_prices`
- `request_orderbook`
- `request_price`

Server emits:

- `all_prices`
- `price_update`
- `orderbook-update`
- `order_update`
- `wallet_update`

## Local Setup

### 1) Install dependencies

```bash
cd server && npm install
cd ../worker && npm install
cd ../client && npm install
cd ..
```

### 2) Start infrastructure

```bash
docker compose up -d
```

This starts:

- MongoDB on `27017`
- Redis on `6379`
- Mongo replica-set init helper (`mongo-init` service)

### 3) Environment variables

Create `server/.env`:

```env
NODE_ENV=development
PORT=5000
MONGO_URI=mongodb://localhost:27017/equitrade?replicaSet=rs0
REDIS_HOST=localhost
REDIS_PORT=6379
CLIENT_URL=http://localhost:5173
JWT_SECRET=replace_with_a_long_random_secret
JWT_EXPIRES_IN=7d
```

Create `client/.env`:

```env
VITE_API_URL=http://localhost:5000/api
VITE_SOCKET_URL=http://localhost:5000
```

### 4) Run all services

Terminal 1:

```bash
cd server
npm run dev
```

Terminal 2:

```bash
cd worker
npm run dev
```

Terminal 3:

```bash
cd client
npm run dev
```

App URLs:

- Frontend: `http://localhost:5173`
- Health check: `http://localhost:5000/health`

## NPM Scripts

### Server

- `npm run dev` - start API with nodemon
- `npm start` - start API with node
- `npm test` - run Jest

### Worker

- `npm run dev` - start worker with nodemon
- `npm start` - start worker with node

### Client

- `npm run dev` - start Vite dev server
- `npm run build` - production build
- `npm run preview` - preview build
- `npm run lint` - lint frontend

## Dependency Snapshot

### Client runtime

- axios, react, react-dom, react-hot-toast, react-router-dom, recharts, socket.io-client, zustand

### Server runtime

- bcryptjs, bullmq, cors, dotenv, express, express-validator, helmet, ioredis, jsonwebtoken, mongoose, morgan, socket.io, winston

### Worker runtime

- bullmq, dotenv, ioredis, mongoose, socket.io-client

## Project Impact

- Engineered a multi-service trading simulator with React, Express, MongoDB, Redis, and BullMQ.
- Built a real-time market data and order stream using Socket.IO events.
- Implemented queue-based order execution and worker-driven settlement workflows.
- Delivered portfolio and wallet accounting features across asynchronous trade states.

## Git Push

```bash
git add .
git commit -m "Update README"
git push
```
