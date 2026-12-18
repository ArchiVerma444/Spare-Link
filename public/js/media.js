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

  async function analyzeImage(dataUrl) {
    const res = await fetch('/api/analyze-part', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ image: dataUrl }),
    });
    const data = await res.json();
    if (!res.ok) throw new Error(data.error || 'Analysis failed');
    return data;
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
