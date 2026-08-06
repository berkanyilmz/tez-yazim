const fetch = require('node-fetch');
const https = require('https');
const http = require('http');

const httpsAgent = new https.Agent({ rejectUnauthorized: false });
const httpAgent = new http.Agent();

function getAgent(url) {
  return url.startsWith('https:') ? httpsAgent : httpAgent;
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
      response.headers.forEach((value, name) => {
        if (name.toLowerCase() !== 'content-encoding') {
          res.set(name, value);
        }
      });
      const data = await response.text();
      res.send(data);
    } catch (err) {
      res.status(500).send(err.message || 'Ollama isteği sırasında hata oluştu');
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
