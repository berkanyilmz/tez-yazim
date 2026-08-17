import * as pdfjsLib from 'pdfjs-dist';
import mammoth from 'mammoth';

pdfjsLib.GlobalWorkerOptions.workerSrc = '/pdf.worker.min.mjs';

export async function fetchAsArrayBuffer(url: string): Promise<ArrayBuffer> {
  const response = await fetch(`/download?url=${encodeURIComponent(url)}`);
  if (!response.ok) {
    const detail = await response.text().catch(() => '');
    throw new Error(`İndirme başarısız: ${response.status} ${response.statusText}\n${detail}`);
  }
  return response.arrayBuffer();
}

export async function extractTextFromPdf(arrayBuffer: ArrayBuffer): Promise<string> {
  const pdf = await pdfjsLib.getDocument({ data: arrayBuffer }).promise;
  let text = '';
  for (let i = 1; i <= pdf.numPages; i++) {
    const page = await pdf.getPage(i);
    const content = await page.getTextContent();
    const pageText = content.items.map((item: any) => item.str).join(' ');
    text += pageText + '\n';
  }
  return text.trim();
}

export async function extractTextFromDocx(arrayBuffer: ArrayBuffer): Promise<string> {
  const result = await mammoth.extractRawText({ arrayBuffer });
  return result.value;
}

export function stripHtml(html: string): string {
  return html
    .replace(/<script[^>]*>[\s\S]*?<\/script>/gi, '')
    .replace(/<style[^>]*>[\s\S]*?<\/style>/gi, '')
    .replace(/<[^>]+>/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

export async function fetchHtmlAsText(url: string): Promise<string> {
  const response = await fetch(`/download?url=${encodeURIComponent(url)}`);
  if (!response.ok) {
    const detail = await response.text().catch(() => '');
    throw new Error(`Sayfa indirilemedi: ${response.status} ${response.statusText}\n${detail}`);
  }

  const contentType = response.headers.get('content-type') || '';
  const buffer = await response.arrayBuffer();

  if (
    contentType.includes('application/pdf') ||
    contentType.includes('application/msword') ||
    contentType.includes('application/vnd.openxmlformats-officedocument.wordprocessingml.document')
  ) {
    return extractDocumentText(url, buffer, contentType);
  }

  const html = new TextDecoder().decode(buffer);
  return stripHtml(html);
}

export async function extractDocumentText(url: string, arrayBuffer: ArrayBuffer, contentType?: string): Promise<string> {
  const lower = url.toLowerCase();
  if (lower.endsWith('.pdf') || contentType?.includes('application/pdf')) {
    return extractTextFromPdf(arrayBuffer);
  }
  if (
    lower.endsWith('.docx') ||
    lower.endsWith('.doc') ||
    contentType?.includes('application/vnd.openxmlformats-officedocument.wordprocessingml.document') ||
    contentType?.includes('application/msword')
  ) {
    return extractTextFromDocx(arrayBuffer);
  }
  throw new Error('Desteklenmeyen dosya formatı. Sadece PDF ve DOCX desteklenmektedir.');
}

export interface OllamaGenerateRequest {
  model: string;
  prompt: string;
  stream: boolean;
  format?: string | object;
  system?: string;
}

export interface OllamaGenerateResponse {
  response: string;
  done: boolean;
}

export async function callOllama(payload: OllamaGenerateRequest): Promise<string> {
  const response = await fetch('/api/generate', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  });

  if (!response.ok) {
    throw new Error(`Ollama isteği başarısız: ${response.status} ${response.statusText}`);
  }

  const data: OllamaGenerateResponse = await response.json();
  return data.response;
}
