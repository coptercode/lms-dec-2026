/**
 * Streams a file or byte range (HTTP 206 Partial Content) for smooth video playback & seeking.
 * Falls back to full 200 response if no Range header is sent.
 */
function parseRangeHeader(rangeHeader, totalSize) {
  if (!rangeHeader || typeof rangeHeader !== 'string' || !rangeHeader.startsWith('bytes=')) {
    return null;
  }
  const spec = rangeHeader.slice(6).split(',')[0].trim();
  const [startStr, endStr] = spec.split('-');
  if (startStr === '' && endStr === '') return 'invalid';

  let start;
  let end;
  if (startStr === '') {
    const suffix = Number(endStr);
    if (!Number.isInteger(suffix) || suffix <= 0) return 'invalid';
    start = Math.max(0, totalSize - suffix);
    end = totalSize - 1;
  } else {
    start = Number(startStr);
    end = endStr === '' ? totalSize - 1 : Number(endStr);
    if (!Number.isInteger(start) || !Number.isInteger(end) || start < 0 || end < start) {
      return 'invalid';
    }
    if (start >= totalSize) return 'invalid';
    end = Math.min(end, totalSize - 1);
  }
  return { start, end };
}

function sendFileResponse({ req, res, file, sizeBytes, buffer = null, createStream = null, inline = false }) {
  const isMedia =
    file.mimeType.startsWith('video/') ||
    file.mimeType.startsWith('image/') ||
    file.mimeType === 'application/pdf';
  const disposition = inline || isMedia && req.query?.download !== '1' && Boolean(req.headers.range) ? 'inline' : inline ? 'inline' : 'attachment';

  res.setHeader('Content-Type', file.mimeType);
  res.setHeader('Accept-Ranges', 'bytes');
  res.setHeader('Content-Disposition', `${disposition}; filename="${file.originalName}"`);
  res.setHeader('X-Content-Type-Options', 'nosniff');

  const range = parseRangeHeader(req.headers.range, sizeBytes);
  if (range === 'invalid') {
    res.setHeader('Content-Range', `bytes */${sizeBytes}`);
    return res.status(416).end();
  }

  if (range) {
    const chunkSize = range.end - range.start + 1;
    res.status(206);
    res.setHeader('Content-Range', `bytes ${range.start}-${range.end}/${sizeBytes}`);
    res.setHeader('Content-Length', String(chunkSize));
    if (createStream) {
      const stream = createStream({ start: range.start, end: range.end });
      stream.on('error', () => {
        if (!res.headersSent) res.status(500).end();
        else res.destroy();
      });
      return stream.pipe(res);
    }
    return res.end(buffer.subarray(range.start, range.end + 1));
  }

  res.setHeader('Content-Length', String(sizeBytes));
  if (createStream) {
    const stream = createStream();
    stream.on('error', () => {
      if (!res.headersSent) res.status(500).end();
      else res.destroy();
    });
    return stream.pipe(res);
  }
  return res.send(buffer);
}

module.exports = { parseRangeHeader, sendFileResponse };
