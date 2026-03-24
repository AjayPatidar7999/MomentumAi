# 🚀 Momentum.ai – Intelligent Meeting Orchestrator (Backend API)

Momentum.ai is a **privacy-first AI Meeting Assistant** designed to automatically capture, analyze, and convert meetings into structured insights and actionable outcomes.

This repository contains the **backend API built with NestJS**, responsible for meeting orchestration, transcript processing, AI summarization, and integrations with productivity tools like Jira and Confluence.

---

# 🎥 Project Demo

Watch the full demo of the project here:

https://drive.google.com/file/d/1yed2U8v9yuKpNgNRtUc8yxLjy1ZWib0x/view?usp=sharing

---

# 🧠 Project Overview

Modern organizations conduct hundreds of meetings every month, but most suffer from:

* Lost decisions and action items
* Lack of meeting accountability
* Manual documentation overhead
* No measurable ROI for meetings

Momentum.ai solves this by **automating meeting intelligence**.

The system joins meetings, listens to conversations, extracts insights, and helps teams take action instantly.

---

# ✨ Key Features

### 📡 Automated Meeting Capture

* Joins Google Meet / Microsoft Teams meetings
* Captures transcripts and metadata
* Identifies speakers and timestamps

### 🧾 AI Meeting Summaries

* Key discussions
* Decisions made
* Action items
* Meeting timeline

### ⚡ Workflow Automation

* Create Jira tickets automatically
* Generate Confluence meeting notes
* Schedule follow-up meetings

### 🤖 AI Assistants

**Global Assistant**

* Search insights across all meetings

Example:

> "What decisions were made about pricing last month?"

**Meeting Assistant**

* Ask questions about a specific meeting

Example:

> "What did we decide about deployment?"

---

# 🏗 Tech Stack

### Backend

* **Framework:** NestJS
* **Language:** TypeScript
* **Architecture:** Modular REST API

### AI & Processing

* OpenAI GPT Models
* Vector Embeddings (RAG)

### Database

* PostgreSQL / MySQL (Planned)
* Supabase (Planned)
* Vector Database for semantic search

### Infrastructure

* Redis
* BullMQ Workers
* Docker Deployment

### Integrations

* Google Meet
* Microsoft Teams
* Jira
* Confluence
* Slack

---

# 🏛 System Architecture

High Level Flow:

User Dashboard
⬇
Meeting Bot Joins Call
⬇
Transcript Capture
⬇
AI Processing (Summaries + Action Items)
⬇
Database Storage
⬇
Dashboard Insights & Automations

---

# 📂 Project Architecture

The backend follows **NestJS modular architecture** where each feature is isolated into its own module.

Each module includes:

* **Controller** → Handles HTTP requests
* **Service** → Business logic
* **Repository** → Database access
* **DTOs** → Request validation and response formatting

---

# 📁 Folder Structure

```
src/
  modules/
    feature-name/
      dto/
        create-feature.dto.ts
        feature-response.dto.ts
      feature.controller.ts
      feature.service.ts
      feature.repository.ts
      feature.module.ts
  app.module.ts
  main.ts
```

---

# ⚙️ Getting Started

### Clone the repository

```
git clone https://github.com/AjayPatidar7999/MomentumAi.git
```

### Install dependencies

```
npm install
```

---

# ▶ Running the Application

### Development Mode

```
npm run start
```

### Watch Mode

```
npm run start:dev
```

### Production Mode

```
npm run start:prod
```

---

# 🧪 Testing

Run unit tests:

```
npm run test
```

Run end-to-end tests:

```
npm run test:e2e
```

Check coverage:

```
npm run test:cov
```

---

# 📊 Future Enhancements

* PostgreSQL production database
* Vector search with pgvector
* Real-time meeting analytics
* Slack workflow automation
* Advanced meeting ROI insights

---

# 🔐 Privacy & Security

Momentum.ai is designed for **enterprise data security**.

* Runs on **local infrastructure**
* Meeting transcripts stored locally
* External APIs used only for processing
* No vendor data retention

---

# 👨‍💻 Author

Ajay Patidar
Software Engineer

GitHub
https://github.com/AjayPatidar7999
