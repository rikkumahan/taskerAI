# Tasker: Context-Aware Corporate Email GraphRAG Engine

Tasker is a production-grade corporate email sync, entity resolution, and property graph querying system. The application parses unstructured email communications, extracts entities and relationships, groups them into logical communities using community detection algorithms, and provides high-accuracy question-answering capabilities through a dual-mode GraphRAG query engine.

---

## Technical Stack

The architecture is split between a serverless Deno/PostgreSQL backend and a React single-page dashboard.

### 1. Database and Storage
- **PostgreSQL**: Managed via Supabase, storing entity nodes, edges, community summaries, tasks, and email metadata.
- **pgvector**: Database extension enabling high-performance HNSW cosine similarity indexes on 384-dimensional vector embeddings.
- **PL/pgSQL**: Relational database operations and transactional graphs are updated atomically using stored procedures.

### 2. Backend (Supabase Edge Functions)
- **Runtime**: Deno TypeScript.
- **API Orchestration**: Stateless endpoints executing JWT-validated requests.
- **Deno-Native Louvain Algorithm**: Modular Louvain clustering implemented natively in TypeScript, eliminating Python-based graph library overhead.
- **Local Embeddings**: Supabase AI `gte-small` model running locally on the Deno host, generating 384-dimensional vectors.
- **Remote LLMs**: High-throughput inference via Groq SDK:
  - Entity/Relationship extraction: Llama 3.1 8B Instant (low latency/cost).
  - Synthesis and Map-Reduce: Llama 3.3 70B Speculative Decoding (high reasoning quality).

### 3. Frontend Web App
- **Core**: React 19, JavaScript (ES6+), Vite.
- **Styling**: Vanilla CSS implementing a modern bento grid layout, dark mode, and responsive flex/grid layouts.
- **Interactions**: Clickable citation badges, dynamic modal details, search configuration toggles, and live progress bars for historical syncing.
- **Visualization**: Interactive SVG force-directed network graph built with D3.js.

---

## User Flow

The application moves users from sign-in to live dashboard updates through structured stages:

### 1. OAuth Sign-In and Token Bootstrapping
- The user authenticates using Google OAuth inside the React frontend.
- OAuth credentials (access token and refresh token) are passed to the `sync` edge function.
- The system registers a Google Cloud Pub/Sub Webhook (`watch`) on the user's Inbox to capture real-time email delivery events.

### 2. Inbox Sync and Queueing
- For new accounts, the system launches an asynchronous historical sync.
- The sync fetches thread IDs progressively using lookback periods (defaulting to 30 days) and scopes query criteria (e.g. INBOX, IMPORTANT, SENT) based on user configuration.
- The function acquires an atomic redis-style concurrency lock on the database to prevent duplicate ingestion routines.

### 3. Extraction, Redaction, and Graph Ingestion
- For each thread, the body content is retrieved, and PII (emails, credentials) is redacted using a multi-phase regex/heuristic pipeline.
- The text is processed by Llama-3.1-8B to extract semantic triplets (entities, relation types, context).
- The raw email body is discarded from the database (Zero-Retention Security), keeping only the semantic summary, preview snippet, and resolved entities.
- Entities are resolved using a two-tier matching strategy (case-insensitive name comparison followed by vector similarity search). If a similar entity is found, they are merged.

### 4. Background Community Detection
- The system extracts all stored graph edges and runs Louvain clustering to group related nodes into communities (e.g. specific projects or organizational topics).
- Llama-3.3-70B analyzes the members and connections within each community to generate a structured JSON report (Community Report) containing a title, thematic summary, findings, and an urgency rating.

### 5. Frontend Dashboard and Graph Exploration
- Users review active tasks, assignments, and deadlines in the directory.
- Senders are browsed in the Contacts Directory alongside their auto-generated biographies.
- Users query the communication history via the Graph Console.

---

## Robust Scaled Architecture

```mermaid
graph TD
    %% Source Ingestion
    A[Gmail API] -->|Realtime Push / Historic Page| B(Sync Edge Function)
    
    %% Ingestion Pipeline
    B -->|1. PII Redaction| C[PII Redactor]
    C -->|2. Triplet Extraction| D[Llama 3.1 8B Extraction]
    D -->|3. Entity Resolution| E{Canonical Resolver}
    
    %% Storage
    E -->|Database Transaction| F[Supabase Postgres DB]
    
    %% Community Detection & Summarization (Background)
    F -->|Edges & Nodes| G(Louvain Partitioning Engine)
    G -->|Communities| H[Llama 3.3 70B Summary Gen]
    H -->|Write Community Reports| F
    
    %% Query Engine
    I(User Search Query) -->|Query Router| J{Search Mode}
    J -->|Local Mode| K[2-Hop Subgraph Search]
    J -->|Global Mode| L[Map-Reduce Engine]
    
    %% Retrieval
    F -->|Vector match / Relations| K
    F -->|Vector match / Reports| L
    K -->|Context Synthesis| M[Llama 3.3 70B Synthesizer]
    L -->|Map-Reduce Synthesis| M
    M -->|Result with Citations| N[React Frontend Dashboard]
```

### Deep Architectural Highlights

#### 1. Zero-Retention Ingestion and PII Redaction
To protect corporate communications, raw email bodies are never stored in plain text long-term. 
- **PII Shielding**: Before sending text to LLMs, email addresses, API tokens, and credentials are redacted via pattern matching in the edge runtime.
- **Zero-Retention Database**: The raw body is used to extract entities and build summaries, and then it is dropped from the database insert payload. Only the resulting entities, relationship edges, and a short 100-character snippet are persisted.

#### 2. Hybrid Name and Vector Entity Resolution
Traditional databases create duplicate nodes for name variations (e.g., "John Doe", "John", "jdoe@company.com"). Tasker resolves these into a single canonical entity node:
- **Case-Insensitive Exact Matching**: Fast checks resolve basic case differences.
- **Semantic Vector Comparison**: If exact match fails, the system runs a cosine similarity query on the `contacts` embeddings using a threshold of 0.85.
- **Deduplication and Biography Merging**: When a match is found, the system appends the alias to the canonical biography, updates the embedding, and maps all new relationship edges to the existing canonical ID.

#### 3. Low-Overhead Louvain Clustering on Edge
Instead of relying on heavy Python libraries (like NetworkX or Graspologic) which cannot run inside lightweight V8/Deno edge environments, Tasker uses a custom TypeScript Louvain algorithm:
- **Edge Native**: Runs directly within Deno's memory limits (under 256MB) by converting the SQL graph tables into lightweight index-based adjacency maps.
- **Graph Condensation**: Compresses nodes and edges iteratively based on modularity optimization, grouping thousands of communications into clusters in less than a second.

#### 4. Dual-Mode GraphRAG Query Routing
The system supports two distinct querying mechanisms depending on the scope of the user's request:
- **Local (Neighborhood) Mode**:
  1. Executes a cosine similarity search to find the top 5 most relevant emails.
  2. Resolves a 2-hop neighborhood of contacts, projects, threads, and tasks connected to these emails.
  3. Feeds the local subgraph structure and snippets to Llama-3.3-70B.
  4. Generates an answer complete with inline citation badges linking directly back to specific source threads.
- **Global (Map-Reduce) Mode**:
  1. Searches the database for the top 8 most similar Community Reports.
  2. Map Step: Queries Llama-3.1-8B in parallel to extract answers from each community report independently (returning `NO_INFO` for irrelevant ones).
  3. Reduce Step: Aggregates the relevant partial answers and feeds them to Llama-3.3-70B to synthesize a comprehensive thematic overview of the entire dataset.

#### 5. Self-Healing Concurrency Locks
Multiple webhooks or manual sync actions can trigger simultaneous sync executions, leading to race conditions and duplicate API calls.
- **Lock Acquisition**: When starting a sync, the system performs an atomic SQL update setting `sync_in_progress = true` and `sync_lock_at = now()`.
- **Automatic TTL Expiry**: The lock has a Time-To-Live (TTL) of 2 minutes. If a function crashes, the next execution breaks the stale lock automatically, keeping the sync engine resilient and self-healing.
