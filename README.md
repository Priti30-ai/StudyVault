# StudyVault

StudyVault is a small cloud-based document manager for students. You can upload notes, assignments, question papers and lab files, tag them with a subject, semester and category, then find them later with search and filters. Files live in a private Amazon S3 bucket and metadata lives in MongoDB Atlas.

**Live demo:** [https://studyvault-priti.duckdns.org](https://studyvault-priti.duckdns.org)  
**API health check:** [https://studyvault-priti.duckdns.org/api/health](https://studyvault-priti.duckdns.org/api/health)

The demo runs on a free-tier EC2 instance and a free DuckDNS subdomain. If it has been stopped to save credits, the first request may take a minute or fail until the instance is started again.

![Node.js](https://img.shields.io/badge/Node.js-20-339933?logo=node.js&logoColor=white)
![React](https://img.shields.io/badge/React-18-61DAFB?logo=react&logoColor=black)
![MongoDB](https://img.shields.io/badge/MongoDB-Atlas-47A248?logo=mongodb&logoColor=white)
![AWS](https://img.shields.io/badge/AWS-EC2%20%7C%20S3-FF9900?logo=amazon-aws&logoColor=white)

## Features

- **Student accounts** — register and sign in with email and password. Passwords are hashed with bcrypt, sessions use JWTs, and login/register are rate limited to 15 attempts per 15 minutes.
- **File uploads** — upload PDF, DOC, DOCX, PPT, PPTX, TXT, JPG, JPEG or PNG files up to 10 MB. Files are stored under `users/{userId}/{uuid}.{ext}` in a private S3 bucket.
- **Metadata and organization** — each document has a subject, semester, category, tags, favorite flag and upload timestamp.
- **Search and filters** — search by file name, subject or tag, filter by category, semester or starred status, and page through results. The documents view supports grid and list layouts.
- **Favorites** — star or unstar a document with one click.
- **Downloads** — the API returns a presigned S3 URL that expires in 5 minutes, so the bucket itself stays private.
- **Edit and delete** — update metadata without re-uploading the file. Deleting a document removes both the S3 object and the MongoDB record.
- **Dashboard** — totals for documents, storage used and starred files, plus breakdowns by category and subject, recent documents and recent activity.
- **Activity log** — records `UPLOAD`, `DOWNLOAD`, `UPDATE`, `DELETE`, `FAVORITE` and `UNFAVORITE` actions with pagination and action filtering.

## Tech stack

| Layer | What is used |
| --- | --- |
| Frontend | React 18, Vite 7, Lucide icons, plain CSS |
| Backend | Node.js 20, Express 4, Multer, Helmet, Morgan, express-rate-limit |
| Database | MongoDB Atlas (Mongoose ODM) |
| File storage | Amazon S3 (`studyvault-priti-documents-2026`, `ap-southeast-2`) |
| Hosting | AWS EC2 `t3.micro` (Amazon Linux 2023), Docker Compose, Nginx |
| TLS | Let's Encrypt certificates with a Certbot webroot challenge |
| AWS access | EC2 IAM instance profile (`StudyVaultEC2Role`), no keys on disk |
| Tests | Node.js built-in test runner and Supertest |

## Architecture

```mermaid
flowchart TD
    Browser[Student browser] -->|HTTPS 443| Nginx[Nginx container]
    Browser -->|HTTP 80| Redirect[301 redirect to HTTPS]
    Redirect --> Browser

    subgraph EC2["AWS EC2 t3.micro - ap-southeast-2"]
        Nginx -->|static files| React[React production build]
        Nginx -->|/api/*| API[Express API container :5000]
        API -.->|instance profile credentials| IMDS[EC2 instance metadata]
    end

    API -->|metadata| Atlas[(MongoDB Atlas)]
    API -->|PutObject / DeleteObject / presign| S3[(Private S3 bucket)]
    Browser -->|temporary presigned GET| S3
```

The backend container is only bound to `127.0.0.1:5000` on the host. Public traffic reaches it through Nginx, which also serves the built React app and handles TLS.

## Project layout

```text
StudyVault/
├── backend/
│   ├── src/
│   │   ├── config/        # MongoDB and AWS S3 clients
│   │   ├── controllers/   # auth, documents, dashboard, activity
│   │   ├── middleware/    # auth, upload validation, errors, 404
│   │   ├── models/        # User, Document, Activity schemas
│   │   ├── routes/        # Express routers
│   │   ├── services/      # S3 and activity helpers
│   │   ├── utils/         # JWT and password helpers
│   │   ├── app.js
│   │   └── server.js
│   ├── tests/             # 100 automated tests
│   ├── Dockerfile
│   └── .env.example
├── frontend/
│   ├── src/
│   │   ├── api/           # fetch wrapper and API methods
│   │   ├── components/    # navbar, modals
│   │   ├── context/       # auth and toast state
│   │   ├── views/         # dashboard, documents, activity
│   │   └── utils/
│   ├── nginx.conf
│   ├── Dockerfile
│   └── .env.example
├── docs/                  # architecture, deployment, security, testing
├── docker-compose.yml
└── setup-ec2.sh
```

## Running locally

You need Node.js 20.19+ (or 22.12+), npm 10+ and a MongoDB instance (local or Atlas). You do not need real AWS credentials just to click around the UI — see the note on mock mode below.

### 1. Backend

```bash
cd backend
npm install
cp .env.example .env
```

Edit `backend/.env` for local development:

```ini
PORT=5000
NODE_ENV=development
CLIENT_URL=http://localhost:5173
FRONTEND_URL=http://localhost:5173

MONGODB_URI=mongodb://127.0.0.1:27017/studyvault

JWT_SECRET=any_long_random_string_for_local_dev
JWT_EXPIRES_IN=7d

AWS_REGION=ap-southeast-2
AWS_S3_BUCKET=studyvault-priti-documents-2026
```

Start the API:

```bash
npm run dev
```

The server listens on `http://localhost:5000` and exposes `GET /api/health`.

**About local S3 storage:** if you do not have AWS credentials, set these in `backend/.env` while `NODE_ENV=development`:

```ini
AWS_ACCESS_KEY_ID=mock_dev_access_key
AWS_SECRET_ACCESS_KEY=mock_dev_secret
```

In that mode uploads are kept in an in-memory map for the current process and download links are placeholders. It is enough to try the upload flow locally; use a real S3 bucket and IAM user (or an instance profile) for actual file storage and downloads.

### 2. Frontend

```bash
cd frontend
npm install
npm run dev
```

Open `http://localhost:5173`. The Vite dev server proxies `/api` requests to `http://localhost:5000`, so you normally do not need a frontend `.env` file. If your backend runs elsewhere, copy `.env.example` to `.env` and set `VITE_API_URL` to the backend URL.

## API overview

All responses use the shape `{ success, message, data? }`. Private routes expect `Authorization: Bearer <token>`.

| Method | Endpoint | Auth | Purpose |
| --- | --- | --- | --- |
| GET | `/api/health` | Public | Service health check |
| POST | `/api/auth/register` | Public | Create a student account |
| POST | `/api/auth/login` | Public | Log in and receive a JWT |
| GET | `/api/auth/me` | Private | Get the signed-in user |
| POST | `/api/documents` | Private | Upload a file (`multipart/form-data`) |
| GET | `/api/documents` | Private | List, search, filter and paginate documents |
| GET | `/api/documents/:id` | Private | Get one document's metadata |
| GET | `/api/documents/:id/download` | Private | Get a 5-minute presigned S3 URL |
| PUT | `/api/documents/:id` | Private | Update metadata |
| PATCH | `/api/documents/:id/favorite` | Private | Toggle favorite status |
| DELETE | `/api/documents/:id` | Private | Delete S3 object and metadata |
| GET | `/api/dashboard/stats` | Private | Dashboard totals and breakdowns |
| GET | `/api/activity` | Private | Activity history with pagination and action filter |

Upload fields: `file`, `subject`, `semester`, `category` (`Notes`, `Assignment`, `Question Paper`, `Practical`, `PPT`, `Reference`, `Other`) and optional `tags`. List filters: `search`, `subject`, `semester`, `category`, `favorite`, `page` and `limit` (max 50).

## Tests and build

```bash
cd backend
npm test
```

The suite runs 100 tests across 34 suites. It needs a MongoDB server: by default it connects to `mongodb://127.0.0.1:27017/studyvault_test`, or it uses `MONGODB_URI` if set. The tests clear the `User`, `Document` and `Activity` collections in that database, so never point `MONGODB_URI` at production when running tests.

```bash
cd frontend
npm run build
```

Vite writes the production bundle to `frontend/dist/`.

## Deployment

Production uses Docker Compose on a single EC2 instance:

- `backend` builds the Express API image and binds `127.0.0.1:5000`.
- `frontend` builds the React app, serves it with Nginx on ports 80 and 443, proxies `/api/` to the backend, and redirects HTTP to HTTPS.
- Let's Encrypt certificates and the Certbot webroot are mounted from external Docker volumes (`studyvault_letsencrypt-data` and `studyvault_certbot-webroot`).

Typical update flow:

```bash
ssh -i "$HOME/Downloads/StudyVault-Key.pem" ec2-user@3.106.220.253
cd /home/ec2-user/StudyVault
git pull origin feature/backend
docker-compose up -d --build
docker-compose ps
```

Secrets such as `MONGODB_URI`, `JWT_SECRET` and the production `.env` file are kept on the server only and are not committed. Step-by-step server setup, firewall rules and certificate renewal are in [docs/DEPLOYMENT.md](docs/DEPLOYMENT.md).

## Security notes

- All document queries include `userId` from the verified JWT, so one student cannot read, edit, download or delete another student's files.
- Files are stored in a private S3 bucket. There is no public bucket access; downloads go through short-lived presigned URLs.
- Authentication uses bcrypt hashes and HS256 JWTs with algorithm pinning.
- `helmet` sets protective HTTP headers, CORS is restricted to configured origins, and rate limiters cover authentication and the API as a whole.
- User input used in regex filters is escaped, file names are sanitized with `path.basename`, and uploads are checked against a MIME and extension allowlist.
- Nginx blocks access to `.env`, `.git`, `.aws` and `.htaccess` paths.

More detail is in [docs/SECURITY.md](docs/SECURITY.md).

## Documentation

- [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md) — component breakdown and request flows
- [docs/DEPLOYMENT.md](docs/DEPLOYMENT.md) — EC2, Docker, Nginx and TLS setup
- [docs/SECURITY.md](docs/SECURITY.md) — threat model and implemented controls
- [docs/TESTING.md](docs/TESTING.md) — test coverage and manual verification checklist
- [docs/DEMO_CHECKLIST.md](docs/DEMO_CHECKLIST.md) — short walkthrough for a project demo
- [backend/README.md](backend/README.md) — backend-specific API reference

## Limitations and possible next steps

- Everything runs on one small EC2 instance. For more traffic I would move the containers behind an ALB and manage them with ECS or an Auto Scaling group.
- The demo uses a free DuckDNS subdomain; a custom domain would be better for a real deployment.
- Search only covers metadata (file name, subject, tags), not text inside PDFs. Amazon Textract or a simple text extractor plus MongoDB text indexes would be the next step.
- There is no email verification or password reset flow yet, and JWTs are not refreshable.
- Local mock S3 mode is intentionally simple: it keeps files in memory and is only meant for development.

## License

ISC
