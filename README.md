# Ragzilla <img width="96" height="113" alt="favicon" src="https://github.com/user-attachments/assets/9fcc838b-344b-4530-b2e2-ee9264b66b37" /> 

AI-powered Document Question Answering using Retrieval-Augmented Generation (RAG).

RAGzilla allows users to upload PDF documents and ask natural language questions. Answers are generated using only the most relevant document passages and are returned with citations to the source pages, making responses verifiable and trustworthy.

## Check-out

🌐 Website: https://ragzilla.vercel.app/

## Problem Statement

Reading large documents and manually finding relevant information is time-consuming. Traditional AI chatbots often generate answers without providing clear evidence from the source material.

RAGzilla solves this problem by:

- Extracting text from PDFs
- Retrieving semantically relevant passages
- Generating answers grounded in document content
- Providing page-level citations
- Supporting multiple document-analysis modes

## Depictions

<img width="1365" height="635" alt="ScreenShot of RAGzilla" src="https://github.com/user-attachments/assets/2798885f-4bf2-4200-840b-afd5d8d3c0f3" />
<img width="1024" height="514" alt="_File_RAGzilla-Presentation pdf__File_" src="https://github.com/user-attachments/assets/2bad364b-5ee9-48dc-a1ac-8446bcbb33e7" />

## Features

### Document Question Answering

Ask questions about uploaded PDFs and receive answers backed by document evidence and citations.

### Semantic Search

Uses vector embeddings and similarity search to identify the most relevant document chunks before generation.

### Multiple AI Modes

- Ask Questions
- Summarize
- Compare Documents
- Explain Simply
- Generate Quizzes

### Citation-Based Responses

Every answer contains source references and page numbers for verification.

### OCR Support

Scanned PDF pages are processed using OCR when text extraction is insufficient.

### Voice Input

Voice dictation support for faster interaction.

### Smart Checklist

Generates evidence-linked review questions and tracks completion.

### Compliance Gap Review

Identifies evidence gaps and potential compliance risks across selected documents.

### Action Plan Generator

Creates prioritized action plans from identified findings and evidence.

## Architecture

### Frontend

- React
- Vite
- PDF.js
- Tesseract.js

### Backend

- Node.js
- Express
- Vercel Functions

### Database & Authentication

- Supabase
- Magic Link Authentication
- Row Level Security (RLS)

### Retrieval Layer

- MiniLM (all-MiniLM-L6-v2)
- FAISS Vector Search
- Hugging Face Embedding Fallback

### Generation Layer

- Gemini Flash-Lite

### Notebook Service

- FastAPI
- Uvicorn
- Google Colab
- ngrok

## Workflow

### 1. Upload & Process Documents

- Upload PDFs
- Extract text using PDF.js
- Apply OCR when necessary
- Split content into chunks
- Generate embeddings

### 2. Retrieve Relevant Context

- Embed user question
- Search document vectors using FAISS
- Retrieve top matching chunks

### 3. Generate Response

- Build evidence-based prompt
- Send relevant context to Gemini
- Generate answer grounded in retrieved passages

### 4. Verify & Cite

- Return answer
- Attach source excerpts
- Include document page references

## Technical Highlights

- Retrieval-Augmented Generation (RAG)
- Semantic Search
- Vector Embeddings
- FAISS Similarity Search
- OCR for Scanned Documents
- Citation-Based Reasoning
- Secure Multi-User Storage
- Serverless Deployment

## Limits

Current workspace constraints:

- 20 MB per PDF
- 250 pages per PDF
- 50 PDFs per workspace
- Chunk Size: 850 characters
- Chunk Overlap: 110 characters

## Future Improvements

- Hybrid Search (Vector + Keyword)
- Multi-language OCR
- Advanced Citation Visualization
- Team Collaboration
- Document Collections
- Enterprise Compliance Workflows


## Project Links

Website:
https://ragzilla.vercel.app/

GitHub:
https://github.com/TSSHARAN-2007/RAGzilla-Document-Question-Answering-Using-RAG

Colab Service:
https://colab.research.google.com/drive/1LCVMsQpe-Q8PQj5R7WBKEkoLtZaCVJO7

## Author

**T.S. Sharan**

Machine Learning Club | Gen AI & LLM

---

Built using Retrieval-Augmented Generation to make document research faster, explainable, and trustworthy.
