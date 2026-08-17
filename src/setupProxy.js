const fetch = require('node-fetch');
const https = require('https');
const http = require('http');

const httpsAgent = new https.Agent({ rejectUnauthorized: false });
const httpAgent = new http.Agent();

function getAgent(url) {
  return url.startsWith('https:') ? httpsAgent : httpAgent;
}

const AYBIS_BASE_URL = 'https://aybis.netbasari.com.tr';

async function refreshAccessToken(refreshToken) {
  const refreshUrl = `${AYBIS_BASE_URL}/api/auth/refresh`;
  const response = await fetch(refreshUrl, {
    agent: getAgent(refreshUrl),
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ refreshToken }),
  });

  if (!response.ok) {
    const text = await response.text().catch(() => '');
    throw new Error(`Token yenileme başarısız: ${response.status} ${response.statusText}\n${text.slice(0, 500)}`);
  }

  return await response.json();
}

async function fetchWithRefresh({ targetUrl, options, accessToken, refreshToken }) {
  let response = await fetch(targetUrl, {
    ...options,
    headers: {
      ...options.headers,
      Authorization: `Bearer ${accessToken}`,
    },
  });

  let refreshedTokens = null;

  if (response.status === 401 && refreshToken) {
    try {
      refreshedTokens = await refreshAccessToken(refreshToken);
      response = await fetch(targetUrl, {
        ...options,
        headers: {
          ...options.headers,
          Authorization: `Bearer ${refreshedTokens.accessToken}`,
        },
      });
    } catch (err) {
      console.error('[token refresh error]', err);
    }
  }

  return { response, refreshedTokens };
}

function forwardResponseHeaders(response, res) {
  response.headers.forEach((value, name) => {
    if (name.toLowerCase() !== 'content-encoding') {
      res.set(name, value);
    }
  });
}

module.exports = function (app) {
  // Ollama API'ye yönlendirme
  app.use('/api/generate', async (req, res) => {
    try {
      const chunks = [];
      for await (const chunk of req) {
        chunks.push(chunk);
      }
      const body = Buffer.concat(chunks).toString();

      const response = await fetch('http://localhost:11434/api/generate', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body,
      });

      res.status(response.status);
      forwardResponseHeaders(response, res);
      const data = await response.text();
      res.send(data);
    } catch (err) {
      res.status(500).send(err.message || 'Ollama isteği sırasında hata oluştu');
    }
  });

  // AYBIS auth refresh endpoint'ine yönlendirme
  app.use('/api/auth/refresh', async (req, res) => {
    try {
      const chunks = [];
      for await (const chunk of req) {
        chunks.push(chunk);
      }
      const body = Buffer.concat(chunks).toString();
      const { refreshToken } = JSON.parse(body || '{}');

      if (!refreshToken) {
        return res.status(400).send('refreshToken gereklidir');
      }

      const tokens = await refreshAccessToken(refreshToken);
      res.json(tokens);
    } catch (err) {
      console.error('[auth refresh proxy error]', err);
      res.status(500).send(err.message || 'Token yenileme sırasında hata oluştu');
    }
  });

  // AYBIS dergi template-rules API'sine CORS sorunu olmadan yönlendirme
  app.use('/api/journal-rules', async (req, res) => {
    try {
      const chunks = [];
      for await (const chunk of req) {
        chunks.push(chunk);
      }
      const body = Buffer.concat(chunks).toString();
      const { journalId, accessToken, refreshToken } = JSON.parse(body || '{}');

      if (!journalId || !accessToken) {
        return res.status(400).send('journalId ve accessToken gereklidir');
      }

      const targetUrl = `${AYBIS_BASE_URL}/api/journals/${encodeURIComponent(journalId)}/template-rules`;
      const { response, refreshedTokens } = await fetchWithRefresh({
        targetUrl,
        options: {
          agent: getAgent(targetUrl),
          method: 'GET',
          headers: {
            Accept: 'application/json',
            'Content-Type': 'application/json',
          },
        },
        accessToken,
        refreshToken,
      });

      res.status(response.status);
      forwardResponseHeaders(response, res);
      if (refreshedTokens) {
        res.set('X-Refreshed-Access-Token', refreshedTokens.accessToken);
        if (refreshedTokens.refreshToken) {
          res.set('X-Refreshed-Refresh-Token', refreshedTokens.refreshToken);
        }
      }
      const data = await response.text();
      res.send(data);
    } catch (err) {
      console.error('[journal-rules proxy error]', err);
      res.status(500).send(err.message || 'Template rules isteği sırasında hata oluştu');
    }
  });

  // AYBIS dergi template-rules API'sini PUT ile güncelleme
  app.use('/api/journal-rules-update', async (req, res) => {
    try {
      const chunks = [];
      for await (const chunk of req) {
        chunks.push(chunk);
      }
      const body = Buffer.concat(chunks).toString();
      const { journalId, accessToken, refreshToken, rules } = JSON.parse(body || '{}');

      if (!journalId || !accessToken) {
        return res.status(400).send('journalId ve accessToken gereklidir');
      }
      if (!rules || typeof rules !== 'object') {
        return res.status(400).send('rules objesi gereklidir');
      }

      const targetUrl = `${AYBIS_BASE_URL}/api/journals/${encodeURIComponent(journalId)}/template-rules`;
      const { response, refreshedTokens } = await fetchWithRefresh({
        targetUrl,
        options: {
          agent: getAgent(targetUrl),
          method: 'PUT',
          headers: {
            Accept: 'application/json',
            'Content-Type': 'application/json',
          },
          body: JSON.stringify({ rules }),
        },
        accessToken,
        refreshToken,
      });

      res.status(response.status);
      forwardResponseHeaders(response, res);
      if (refreshedTokens) {
        res.set('X-Refreshed-Access-Token', refreshedTokens.accessToken);
        if (refreshedTokens.refreshToken) {
          res.set('X-Refreshed-Refresh-Token', refreshedTokens.refreshToken);
        }
      }
      const data = await response.text();
      res.send(data);
    } catch (err) {
      console.error('[journal-rules-update proxy error]', err);
      res.status(500).send(err.message || 'Template rules güncellenirken hata oluştu');
    }
  });

  // Harici kılavuz/PDF/docx dosyalarını CORS sorunu olmadan indirmek için proxy
  app.use('/download', async (req, res) => {
    const targetUrl = req.query.url;
    if (!targetUrl || typeof targetUrl !== 'string') {
      return res.status(400).send('url parametresi gerekli');
    }

    try {
      const response = await fetch(targetUrl, {
        agent: getAgent(targetUrl),
        headers: {
          'User-Agent':
            'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Safari/537.36',
          Accept:
            'text/html,application/xhtml+xml,application/xml,application/pdf,application/vnd.openxmlformats-officedocument.wordprocessingml.document,*/*',
        },
        redirect: 'follow',
      });

      if (!response.ok) {
        const body = await response.text().catch(() => '');
        return res.status(response.status).send(
          `Hedef sunucu hatası: ${response.status} ${response.statusText}\n${body.slice(0, 500)}`
        );
      }

      const contentType = response.headers.get('content-type');
      if (contentType) {
        res.set('Content-Type', contentType);
      }

      const buffer = await response.buffer();
      res.send(buffer);
    } catch (err) {
      const detail = err.cause ? `\nCause: ${err.cause.message || err.cause}` : '';
      console.error('[download proxy error]', targetUrl, err, err.cause);
      res.status(500).send((err.message || 'İndirme sırasında hata oluştu') + detail);
    }
  });
};
