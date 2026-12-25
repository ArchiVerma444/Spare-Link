/* Photo + voice input for find/list a part. Real API calls, no canned results. */
(function () {
  // Downscale the photo in the browser (max 1024px) before uploading.
  function resizeImage(file, maxSize = 1024) {
    return new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.onerror = () => reject(new Error('Could not read that file'));
      reader.onload = () => {
        const img = new Image();
        img.onerror = () => reject(new Error('That file is not a readable image'));
        img.onload = () => {
          const scale = Math.min(1, maxSize / Math.max(img.width, img.height));
          const canvas = document.createElement('canvas');
          canvas.width = Math.round(img.width * scale);
          canvas.height = Math.round(img.height * scale);
          canvas.getContext('2d').drawImage(img, 0, 0, canvas.width, canvas.height);
          resolve(canvas.toDataURL('image/jpeg', 0.82));
        };
        img.src = reader.result;
      };
      reader.readAsDataURL(file);
    });
  }

  const COOLDOWN_MS = 20000; // free tier allows ~3 photo scans per minute
  let scanning = false;

  function lastScan() {
    try { return Number(localStorage.getItem('link_last_scan') || 0); } catch { return 0; }
  }
  function markScan() {
    try { localStorage.setItem('link_last_scan', String(Date.now())); } catch {}
  }

  async function countdown(seconds, onStatus, label) {
    for (let left = seconds; left > 0; left--) {
      if (onStatus) onStatus(label + left + 's…');
      await new Promise((r) => setTimeout(r, 1000));
    }
  }

  async function analyzeImage(dataUrl, onStatus) {
    if (scanning) throw new Error('A photo is already being analysed — please wait.');
    scanning = true;
    try {
      const waitLeft = Math.ceil((COOLDOWN_MS - (Date.now() - lastScan())) / 1000);
      if (waitLeft > 0) {
        await countdown(waitLeft, onStatus, 'Cooling down — scanning again in ');
      }
      for (let attempt = 0; attempt < 2; attempt++) {
        const res = await fetch('/api/analyze-part', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ image: dataUrl }),
        });
        const data = await res.json().catch(() => ({}));
        if (res.ok) {
          markScan();
          return data;
        }
        if (res.status === 429 && attempt === 0) {
          const wait = Math.min(30, Math.max(1, Number(data.retry_after) || 10));
          await countdown(wait, onStatus, 'Limit reached — retrying in ');
          if (onStatus) onStatus('Retrying now…');
          continue;
        }
        if (res.status === 429) markScan();
        throw new Error(data.error || 'Analysis failed');
      }
    } finally {
      scanning = false;
    }
  }

  async function transcribe(dataUrl) {
    const res = await fetch('/api/transcribe', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ audio: dataUrl }),
    });
    const data = await res.json();
    if (!res.ok) throw new Error(data.error || 'Transcription failed');
    return data.text || '';
  }

  // Microphone recorder (requires HTTPS or localhost).
  class VoiceRecorder {
    constructor() { this.recorder = null; this.chunks = []; }

    async start() {
      if (!navigator.mediaDevices?.getUserMedia) {
        throw new Error('This browser has no microphone support');
      }
      this.stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      this.chunks = [];
      this.recorder = new MediaRecorder(this.stream);
      this.recorder.ondataavailable = (e) => { if (e.data.size) this.chunks.push(e.data); };
      this.recorder.start();
    }

    stop() {
      return new Promise((resolve, reject) => {
        if (!this.recorder) return reject(new Error('Not recording'));
        this.recorder.onstop = () => {
          this.stream.getTracks().forEach((t) => t.stop());
          const blob = new Blob(this.chunks, { type: this.recorder.mimeType || 'audio/webm' });
          const reader = new FileReader();
          reader.onload = () => resolve(reader.result);
          reader.onerror = () => reject(new Error('Could not read the recording'));
          reader.readAsDataURL(blob);
        };
        this.recorder.stop();
      });
    }
  }

  window.LinkMedia = { resizeImage, analyzeImage, transcribe, VoiceRecorder };
})();
