// Voice Recorder & Note Taker App

class VoiceRecorderApp {
    constructor() {
        this.mediaRecorder = null;
        this.audioChunks = [];
        this.audioContext = null;
        this.recordingStartTime = null;
        this.timerInterval = null;
        this.recordings = [];
        this.currentNotes = '';
        this.isRecording = false;
        
        // Speech Recognition properties
        this.recognition = null;
        this.interimTranscript = '';
        this.finalTranscript = '';
        this.isSpeechRecognitionSupported = false;
        this.isListening = false;

        this.initElements();
        this.initSpeechRecognition();
        this.initAuth();
        this.attachEventListeners();
        this.loadRecordings();
    }

    initElements() {
        // Recording controls
        this.recordBtn = document.getElementById('recordBtn');
        this.stopBtn = document.getElementById('stopBtn');
        this.cancelBtn = document.getElementById('cancelBtn');
        this.playBtn = document.getElementById('playBtn');
        this.saveBtn = document.getElementById('saveBtn');
        this.discardBtn = document.getElementById('discardBtn');

        // Display elements
        this.recordingTime = document.getElementById('recordingTime');
        this.recordingStatus = document.getElementById('recordingStatus');
        this.recordingPreview = document.getElementById('recordingPreview');
        this.audioPlayback = document.getElementById('audioPlayback');

        // Notes and Transcript
        this.notesInput = document.getElementById('notesInput');
        this.charCount = document.getElementById('charCount');
        this.transcriptDisplay = document.getElementById('transcriptDisplay');
        this.transcriptContent = document.getElementById('transcriptContent');
        this.transcriptStatus = document.getElementById('transcriptStatus');

        // Recordings list
        this.recordingsList = document.getElementById('recordingsList');
        this.searchInput = document.getElementById('searchInput');
        this.sortSelect = document.getElementById('sortSelect');
    }

    initSpeechRecognition() {
        const SpeechRecognition = window.SpeechRecognition || window.webkitSpeechRecognition;
        
        if (SpeechRecognition) {
            this.isSpeechRecognitionSupported = true;
            this.recognition = new SpeechRecognition();
            
            // Configure speech recognition
            this.recognition.continuous = true;
            this.recognition.interimResults = true;
            this.recognition.lang = 'en-US';
            
            // Handle results
            this.recognition.addEventListener('result', (event) => {
                this.interimTranscript = '';
                
                for (let i = event.resultIndex; i < event.results.length; i++) {
                    const transcript = event.results[i][0].transcript;
                    
                    // Add space before new word if previous text exists
                    if (event.results[i].isFinal) {
                        this.finalTranscript += transcript + ' ';
                    } else {
                        this.interimTranscript += transcript;
                    }
                }
                
                // Update display with final + interim transcript
                this.updateTranscriptDisplay();
            });
            
            this.recognition.addEventListener('end', () => {
                // Restart recognition if still recording
                if (this.isRecording && this.isListening) {
                    try {
                        this.recognition.start();
                    } catch (error) {
                        // Recognition already started
                    }
                }
            });
            
            this.recognition.addEventListener('error', (event) => {
                console.error('Speech recognition error:', event.error);
                if (event.error !== 'no-speech') {
                    this.transcriptStatus.textContent = `Error: ${event.error}`;
                }
            });
        }
    }

    updateTranscriptDisplay() {
        const displayText = (this.finalTranscript + this.interimTranscript).trim();
        this.transcriptContent.textContent = displayText || 'Listening...';
        
        // Show interim vs final
        if (this.interimTranscript) {
            this.transcriptStatus.textContent = `${this.finalTranscript ? '✓' : ''} Listening... (interim)`;
        } else {
            this.transcriptStatus.textContent = this.finalTranscript ? '✓ Captured' : 'Listening...';
        }
    }

    attachEventListeners() {
        this.recordBtn.addEventListener('click', () => this.startRecording());
        this.stopBtn.addEventListener('click', () => this.stopRecording());
        this.cancelBtn.addEventListener('click', () => this.cancelRecording());
        this.playBtn.addEventListener('click', () => this.audioPlayback.play());
        this.saveBtn.addEventListener('click', () => this.saveRecording());
        this.discardBtn.addEventListener('click', () => this.discardRecording());

        this.notesInput.addEventListener('input', () => this.updateCharCount());
        this.searchInput.addEventListener('input', () => this.filterRecordings());
        this.sortSelect.addEventListener('change', () => this.sortRecordings());
    }

    async startRecording() {
        try {
            const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
            this.audioContext = new (window.AudioContext || window.webkitAudioContext)();
            
            this.mediaRecorder = new MediaRecorder(stream);
            this.audioChunks = [];
            this.isRecording = true;
            this.recordingStartTime = Date.now();
            
            // Reset transcript
            this.finalTranscript = '';
            this.interimTranscript = '';

            this.mediaRecorder.addEventListener('dataavailable', (event) => {
                this.audioChunks.push(event.data);
            });

            this.mediaRecorder.addEventListener('stop', () => {
                const audioBlob = new Blob(this.audioChunks, { type: 'audio/webm' });
                const audioUrl = URL.createObjectURL(audioBlob);
                this.audioPlayback.src = audioUrl;
                this.recordingPreview.style.display = 'block';
            });

            this.mediaRecorder.start();
            this.startTimer();
            this.updateUI('recording');
            
            // Start speech recognition
            if (this.isSpeechRecognitionSupported) {
                this.isListening = true;
                this.transcriptDisplay.style.display = 'block';
                this.notesInput.style.display = 'none';
                try {
                    this.recognition.start();
                } catch (error) {
                    console.error('Error starting speech recognition:', error);
                }
            }
        } catch (error) {
            console.error('Error accessing microphone:', error);
            alert('Please allow microphone access to record audio.');
        }
    }

    stopRecording() {
        if (this.mediaRecorder && this.mediaRecorder.state !== 'inactive') {
            this.mediaRecorder.stop();
            this.mediaRecorder.stream.getTracks().forEach(track => track.stop());
            this.isRecording = false;
            this.stopTimer();
            this.updateUI('preview');
        }
        
        // Stop and finalize speech recognition
        if (this.isSpeechRecognitionSupported && this.isListening) {
            this.isListening = false;
            try {
                this.recognition.stop();
            } catch (error) {
                console.error('Error stopping speech recognition:', error);
            }
            
            // Transfer transcript to notes
            const finalText = (this.finalTranscript + this.interimTranscript).trim();
            if (finalText) {
                this.notesInput.value = finalText;
                this.updateCharCount();
            }
            
            // Hide transcript and show notes
            this.transcriptDisplay.style.display = 'none';
            this.notesInput.style.display = 'block';
        }
    }

    cancelRecording() {
        if (this.mediaRecorder && this.mediaRecorder.state !== 'inactive') {
            this.mediaRecorder.stop();
            this.mediaRecorder.stream.getTracks().forEach(track => track.stop());
        }
        
        // Stop speech recognition
        if (this.isSpeechRecognitionSupported && this.isListening) {
            this.isListening = false;
            try {
                this.recognition.stop();
            } catch (error) {
                console.error('Error stopping speech recognition:', error);
            }
        }
        
        this.audioChunks = [];
        this.audioPlayback.src = '';
        this.recordingPreview.style.display = 'none';
        this.isRecording = false;
        this.stopTimer();
        this.resetTimer();
        this.updateUI('idle');
        
        // Reset transcript display
        this.finalTranscript = '';
        this.interimTranscript = '';
        this.transcriptDisplay.style.display = 'none';
        this.notesInput.style.display = 'block';
    }

    startTimer() {
        this.timerInterval = setInterval(() => {
            const elapsed = Math.floor((Date.now() - this.recordingStartTime) / 1000);
            const minutes = Math.floor(elapsed / 60);
            const seconds = elapsed % 60;
            this.recordingTime.textContent = `${String(minutes).padStart(2, '0')}:${String(seconds).padStart(2, '0')}`;
        }, 100);
    }

    stopTimer() {
        if (this.timerInterval) {
            clearInterval(this.timerInterval);
            this.timerInterval = null;
        }
    }

    resetTimer() {
        this.recordingTime.textContent = '00:00';
    }

    updateUI(state) {
        switch (state) {
            case 'recording':
                this.recordBtn.disabled = true;
                this.stopBtn.disabled = false;
                this.cancelBtn.disabled = false;
                this.recordingStatus.textContent = '🔴 Recording...';
                this.recordingPreview.style.display = 'none';
                break;
            case 'preview':
                this.recordBtn.disabled = false;
                this.stopBtn.disabled = true;
                this.cancelBtn.disabled = true;
                this.recordingStatus.textContent = '✓ Ready to save';
                break;
            case 'idle':
                this.recordBtn.disabled = false;
                this.stopBtn.disabled = true;
                this.cancelBtn.disabled = true;
                this.recordingStatus.textContent = 'Ready to record';
                this.resetTimer();
                break;
        }
    }

    updateCharCount() {
        this.currentNotes = this.notesInput.value;
        this.charCount.textContent = `${this.currentNotes.length} characters`;
    }

    saveRecording() {
        const title = prompt('Enter a title for this recording:', `Recording - ${new Date().toLocaleString()}`);
        if (title === null) return;

        const recording = {
            id: Date.now(),
            title: title || `Recording - ${new Date().toLocaleString()}`,
            date: new Date().toLocaleString(),
            duration: this.recordingTime.textContent,
            audioData: this.audioPlayback.src,
            notes: this.currentNotes || ''
        };

        this.recordings.unshift(recording);
        this.saveRecordingsToStorage();
        this.displayRecordings();
        this.discardRecording();
        this.notesInput.value = '';
        this.updateCharCount();
        
        alert('Recording saved successfully!');
    }

    discardRecording() {
        this.audioChunks = [];
        this.audioPlayback.src = '';
        this.recordingPreview.style.display = 'none';
        this.updateUI('idle');
    }

    saveRecordingsToStorage() {
        const data = this.recordings.map(rec => ({
            ...rec,
            audioData: rec.audioData
        }));
        localStorage.setItem('voiceRecordings', JSON.stringify(data));
    }

    loadRecordings() {
        const data = localStorage.getItem('voiceRecordings');
        this.recordings = data ? JSON.parse(data) : [];
        this.displayRecordings();
    }

    displayRecordings() {
        if (this.recordings.length === 0) {
            this.recordingsList.innerHTML = `
                <div class="empty-state">
                    <p>No recordings yet. Start by recording your first note!</p>
                </div>
            `;
            return;
        }

        this.recordingsList.innerHTML = this.recordings.map(recording => `
            <div class="recording-item" data-id="${recording.id}">
                <div class="recording-header">
                    <div class="recording-title">${this.escapeHtml(recording.title)}</div>
                </div>
                <div style="margin-bottom: 10px;">
                    <span class="recording-duration">${recording.duration}</span>
                    <span class="recording-date">${recording.date}</span>
                </div>
                <audio class="recording-audio" src="${recording.audioData}" controls></audio>
                ${recording.notes ? `
                    <div class="recording-notes">
                        <div class="recording-notes-title">📝 Notes:</div>
                        <div>${this.escapeHtml(recording.notes)}</div>
                    </div>
                ` : '<div class="recording-notes"><div class="recording-notes-empty">No notes added</div></div>'}
                <div class="recording-actions">
                    <button class="btn btn-small btn-edit" onclick="app.editRecording(${recording.id})">Edit</button>
                    <button class="btn btn-small btn-export" onclick="app.showExportOptions(${recording.id})">Export</button>
                    <button class="btn btn-small btn-delete" onclick="app.deleteRecording(${recording.id})">Delete</button>
                </div>
                <div class="export-options" id="export-${recording.id}" style="display: none; margin-top: 10px; padding: 10px; background: #f9fafb; border-radius: 8px;">
                    <div class="export-buttons">
                        <button class="btn btn-tiny btn-export-pdf" onclick="app.exportToPDF(${recording.id})">📄 PDF</button>
                        <button class="btn btn-tiny btn-export-word" onclick="app.exportToWord(${recording.id})">📋 Word</button>
                        <button class="btn btn-tiny btn-export-txt" onclick="app.exportToText(${recording.id})">📃 Text</button>
                    </div>
                </div>
            </div>
        `).join('');
    }

    editRecording(id) {
        const recording = this.recordings.find(r => r.id === id);
        if (!recording) return;

        const newNotes = prompt('Edit notes for this recording:', recording.notes);
        if (newNotes === null) return;

        recording.notes = newNotes;
        this.saveRecordingsToStorage();
        this.displayRecordings();
    }

    deleteRecording(id) {
        if (confirm('Are you sure you want to delete this recording?')) {
            this.recordings = this.recordings.filter(r => r.id !== id);
            this.saveRecordingsToStorage();
            this.displayRecordings();
        }
    }

    filterRecordings() {
        const searchTerm = this.searchInput.value.toLowerCase();
        const items = document.querySelectorAll('.recording-item');

        items.forEach(item => {
            const title = item.querySelector('.recording-title').textContent.toLowerCase();
            const notes = item.querySelector('.recording-notes')?.textContent.toLowerCase() || '';
            const matches = title.includes(searchTerm) || notes.includes(searchTerm);
            item.style.display = matches ? 'block' : 'none';
        });
    }

    sortRecordings() {
        const sortValue = this.sortSelect.value;

        switch (sortValue) {
            case 'newest':
                this.recordings.sort((a, b) => b.id - a.id);
                break;
            case 'oldest':
                this.recordings.sort((a, b) => a.id - b.id);
                break;
            case 'name':
                this.recordings.sort((a, b) => a.title.localeCompare(b.title));
                break;
        }

        this.displayRecordings();
    }

    escapeHtml(text) {
        const div = document.createElement('div');
        div.textContent = text;
        return div.innerHTML;
    }

    showExportOptions(id) {
        const exportDiv = document.getElementById(`export-${id}`);
        if (exportDiv) {
            exportDiv.style.display = exportDiv.style.display === 'none' ? 'block' : 'none';
        }
    }

    exportToPDF(id) {
        const recording = this.recordings.find(r => r.id === id);
        if (!recording) return;

        const element = document.createElement('div');
        element.style.padding = '20px';
        element.innerHTML = `
            <h2>${this.escapeHtml(recording.title)}</h2>
            <p><strong>Date:</strong> ${recording.date}</p>
            <p><strong>Duration:</strong> ${recording.duration}</p>
            <hr>
            <h3>Notes:</h3>
            <p>${this.escapeHtml(recording.notes || 'No notes added')}</p>
        `;

        const opt = {
            margin: 10,
            filename: `${recording.title.replace(/[^a-z0-9]/gi, '_')}.pdf`,
            image: { type: 'jpeg', quality: 0.98 },
            html2canvas: { scale: 2 },
            jsPDF: { orientation: 'portrait', unit: 'mm', format: 'a4' }
        };

        html2pdf().set(opt).from(element).save();
    }

    exportToWord(id) {
        const recording = this.recordings.find(r => r.id === id);
        if (!recording) return;

        // Create a simple HTML table format that can be opened in Word
        const html = `
            <html>
            <head>
                <meta charset="UTF-8">
                <style>
                    body { font-family: Calibri, Arial; margin: 20px; }
                    h2 { color: #333; }
                    table { border-collapse: collapse; width: 100%; }
                    td { border: 1px solid #ddd; padding: 8px; }
                    th { background-color: #667eea; color: white; padding: 8px; }
                </style>
            </head>
            <body>
                <h2>${this.escapeHtml(recording.title)}</h2>
                <table>
                    <tr>
                        <th>Property</th>
                        <th>Value</th>
                    </tr>
                    <tr>
                        <td>Date</td>
                        <td>${recording.date}</td>
                    </tr>
                    <tr>
                        <td>Duration</td>
                        <td>${recording.duration}</td>
                    </tr>
                    <tr>
                        <td>Notes</td>
                        <td>${this.escapeHtml(recording.notes || 'No notes added')}</td>
                    </tr>
                </table>
            </body>
            </html>
        `;

        const blob = new Blob([html], { type: 'application/msword' });
        const url = URL.createObjectURL(blob);
        const link = document.createElement('a');
        link.href = url;
        link.download = `${recording.title.replace(/[^a-z0-9]/gi, '_')}.doc`;
        link.click();
        URL.revokeObjectURL(url);
    }

    exportToText(id) {
        const recording = this.recordings.find(r => r.id === id);
        if (!recording) return;

        const text = `
RECORDING: ${recording.title}
Date: ${recording.date}
Duration: ${recording.duration}

NOTES:
${recording.notes || 'No notes added'}
        `.trim();

        const blob = new Blob([text], { type: 'text/plain' });
        const url = URL.createObjectURL(blob);
        const link = document.createElement('a');
        link.href = url;
        link.download = `${recording.title.replace(/[^a-z0-9]/gi, '_')}.txt`;
        link.click();
        URL.revokeObjectURL(url);
    }

    // --- Authentication (simple client-side) ---
    initAuth() {
        // elements
        this.authOverlay = document.getElementById('authOverlay');
        this.overlaySignIn = document.getElementById('overlaySignIn');
        this.overlayRegister = document.getElementById('overlayRegister');
        this.authModal = document.getElementById('authModal');
        this.authTitle = document.getElementById('authTitle');
        this.authUsername = document.getElementById('authUsername');
        this.authPassword = document.getElementById('authPassword');
        this.authEmail = document.getElementById('authEmail');
        this.authSubmit = document.getElementById('authSubmit');
        this.authCancel = document.getElementById('authCancel');
        this.authMessage = document.getElementById('authMessage');

        // OTP modal elements
        this.otpModal = document.getElementById('otpModal');
        this.otpCode = document.getElementById('otpCode');
        this.otpVerify = document.getElementById('otpVerify');
        this.otpResend = document.getElementById('otpResend');
        this.otpCancel = document.getElementById('otpCancel');
        this.otpMessage = document.getElementById('otpMessage');

        // Settings elements
        this.settingsModal = document.getElementById('settingsModal');
        this.btnSettings = document.getElementById('btnSettings');
        this.btnLogout = document.getElementById('btnLogout');
        this.btnCloseSettings = document.getElementById('btnCloseSettings');
        this.themeToggle = document.getElementById('themeToggle');
        this.fontSizeSlider = document.getElementById('fontSizeSlider');
        this.fontSizeValue = document.getElementById('fontSizeValue');
        this.settingsUsername = document.getElementById('settingsUsername');
        this.userDisplay = document.getElementById('userDisplay');
        this.dbStatus = document.getElementById('dbStatus');

        // Admin elements
        this.btnAdmin = document.getElementById('btnAdmin');
        this.btnAdminPanel = document.getElementById('btnAdminPanel');
        this.adminModal = document.getElementById('adminModal');
        this.btnCloseAdmin = document.getElementById('btnCloseAdmin');
        this.adminUsersList = document.getElementById('adminUsersList');
        this.adminRecordingsList = document.getElementById('adminRecordingsList');
        this.adminSettings = document.getElementById('adminSettings');

        // Load user settings
        this.userSettings = this.loadUserSettings();

        this.users = this.loadUsersFromStorage();
        // ensure admin exists
        if (!this.users.find(u => u.username === 'admin')) {
            this.hashPassword('admin').then(hash => {
                this.users.push({ username: 'admin', passwordHash: hash, isAdmin: true });
                this.saveUsersToStorage();
            });
        }

        this.currentUser = this.loadCurrentUser();
        this.updateAuthUI();
        this.applyUserSettings();

        // events
        if (this.overlaySignIn) this.overlaySignIn.addEventListener('click', () => this.openAuthModal('login'));
        if (this.overlayRegister) this.overlayRegister.addEventListener('click', () => this.openAuthModal('register'));
        if (this.authSubmit) this.authSubmit.addEventListener('click', () => this.handleAuthSubmit());
        if (this.authCancel) this.authCancel.addEventListener('click', () => this.closeAuthModal());

        if (this.otpVerify) this.otpVerify.addEventListener('click', () => this.handleOtpVerify());
        if (this.otpResend) this.otpResend.addEventListener('click', () => this.handleOtpResend());
        if (this.otpCancel) this.otpCancel.addEventListener('click', () => this.closeOtpModal());
        
        // Settings events
        if (this.btnSettings) this.btnSettings.addEventListener('click', () => this.openSettings());
        if (this.btnCloseSettings) this.btnCloseSettings.addEventListener('click', () => this.closeSettings());
        if (this.btnLogout) this.btnLogout.addEventListener('click', () => this.logout());
        if (this.themeToggle) this.themeToggle.addEventListener('change', (e) => this.toggleTheme(e.target.checked));
        if (this.fontSizeSlider) this.fontSizeSlider.addEventListener('input', (e) => this.changeFontSize(e.target.value));

        // Admin events
        if (this.btnAdmin) this.btnAdmin.addEventListener('click', () => this.openAdminPanel());
        if (this.btnAdminPanel) this.btnAdminPanel.addEventListener('click', () => this.openAdminPanel());
        if (this.btnCloseAdmin) this.btnCloseAdmin.addEventListener('click', () => this.closeAdminPanel());

        this.checkDbHealth();
        setInterval(() => this.checkDbHealth(), 30000);
    }

    // Settings Management
    loadUserSettings() {
        const raw = localStorage.getItem('voiceUserSettings');
        return raw ? JSON.parse(raw) : { darkMode: false, fontSize: 16 };
    }

    saveUserSettings() {
        localStorage.setItem('voiceUserSettings', JSON.stringify(this.userSettings));
    }

    applyUserSettings() {
        if (this.userSettings.darkMode) {
            document.body.classList.add('dark-mode');
            if (this.themeToggle) this.themeToggle.checked = true;
        } else {
            document.body.classList.remove('dark-mode');
            if (this.themeToggle) this.themeToggle.checked = false;
        }
        document.documentElement.style.fontSize = this.userSettings.fontSize + 'px';
        if (this.fontSizeSlider) this.fontSizeSlider.value = this.userSettings.fontSize;
        if (this.fontSizeValue) this.fontSizeValue.textContent = this.userSettings.fontSize + 'px';
    }

    toggleTheme(isDarkMode) {
        this.userSettings.darkMode = isDarkMode;
        this.saveUserSettings();
        this.applyUserSettings();
    }

    changeFontSize(size) {
        this.userSettings.fontSize = parseInt(size);
        this.saveUserSettings();
        this.applyUserSettings();
    }

    openSettings() {
        if (this.settingsModal) {
            this.settingsModal.style.display = 'flex';
            if (this.settingsUsername && this.currentUser) {
                this.settingsUsername.textContent = this.currentUser.username;
            }
            if (this.adminSettings && this.currentUser && this.currentUser.isAdmin) {
                this.adminSettings.style.display = 'block';
            }
        }
    }

    closeSettings() {
        if (this.settingsModal) this.settingsModal.style.display = 'none';
    }

    logout() {
        this.currentUser = null;
        this.saveCurrentUser();
        this.updateAuthUI();
        this.closeSettings();
        this.loadRecordings();
    }

    openAdminPanel() {
        if (!this.currentUser || !this.currentUser.isAdmin) return;
        this.populateAdminUsers();
        this.populateAdminRecordings();
        if (this.adminModal) this.adminModal.style.display = 'flex';
        if (this.settingsModal) this.settingsModal.style.display = 'none';
    }

    closeAdminPanel() {
        if (this.adminModal) this.adminModal.style.display = 'none';
    }

    populateAdminUsers() {
        if (!this.adminUsersList) return;
        this.adminUsersList.innerHTML = '';
        this.users.forEach(u => {
            const div = document.createElement('div');
            div.style.cssText = 'display:flex; justify-content:space-between; align-items:center; padding:8px; border-bottom:1px solid #e0e0e0;';
            const label = document.createElement('div');
            label.textContent = `${u.username} ${u.isAdmin ? '(admin)' : ''}`;
            div.appendChild(label);
            
            if (u.username !== this.currentUser.username) {
                const deleteBtn = document.createElement('button');
                deleteBtn.className = 'btn btn-small btn-delete';
                deleteBtn.textContent = 'Delete';
                deleteBtn.addEventListener('click', () => {
                    if (confirm(`Delete user ${u.username} and their recordings?`)) {
                        this.deleteUser(u.username);
                    }
                });
                div.appendChild(deleteBtn);
            }
            this.adminUsersList.appendChild(div);
        });
    }

    populateAdminRecordings() {
        if (!this.adminRecordingsList) return;
        this.adminRecordingsList.innerHTML = '';
        const allRecs = this.getAllRecordings();
        if (!allRecs.length) {
            this.adminRecordingsList.innerHTML = '<p style="color:#999;">No recordings</p>';
            return;
        }
        allRecs.forEach(r => {
            const div = document.createElement('div');
            div.style.cssText = 'padding:8px; border-bottom:1px solid #e0e0e0;';
            div.innerHTML = `<strong>${r.title}</strong> by ${r.owner || 'unknown'}<br/><small>${r.date}</small>`;
            const deleteBtn = document.createElement('button');
            deleteBtn.className = 'btn btn-small btn-delete';
            deleteBtn.textContent = 'Delete';
            deleteBtn.addEventListener('click', () => {
                if (confirm('Delete this recording?')) {
                    this.adminDeleteRecording(r);
                }
            });
            div.appendChild(deleteBtn);
            this.adminRecordingsList.appendChild(div);
        });
    }

    deleteUser(username) {
        this.users = this.users.filter(u => u.username !== username);
        this.saveUsersToStorage();
        localStorage.removeItem(`voiceRecordings_${username}`);
        this.populateAdminUsers();
        this.populateAdminRecordings();
    }

    getAllRecordings() {
        const all = [];
        this.users.forEach(u => {
            const raw = localStorage.getItem(`voiceRecordings_${u.username}`);
            if (raw) {
                try {
                    const arr = JSON.parse(raw);
                    arr.forEach(r => all.push({ ...r, owner: u.username }));
                } catch (e) {}
            }
        });
        return all.sort((a, b) => b.id - a.id);
    }

    adminDeleteRecording(rec) {
        const raw = localStorage.getItem(`voiceRecordings_${rec.owner}`);
        if (raw) {
            let arr = JSON.parse(raw);
            arr = arr.filter(r => r.id !== rec.id);
            localStorage.setItem(`voiceRecordings_${rec.owner}`, JSON.stringify(arr));
        }
        this.populateAdminRecordings();
        this.loadRecordings();
    }

    loadUsersFromStorage() {
        const raw = localStorage.getItem('voiceUsers');
        return raw ? JSON.parse(raw) : [];
    }

    saveUsersToStorage() {
        localStorage.setItem('voiceUsers', JSON.stringify(this.users));
    }

    loadCurrentUser() {
        const raw = sessionStorage.getItem('voiceCurrentUser');
        return raw ? JSON.parse(raw) : null;
    }

    saveCurrentUser() {
        if (this.currentUser) sessionStorage.setItem('voiceCurrentUser', JSON.stringify(this.currentUser));
        else sessionStorage.removeItem('voiceCurrentUser');
    }

    openAuthModal(mode) {
        this.authMode = mode;
        this.authTitle.textContent = mode === 'login' ? 'Sign In' : 'Register';
        if (this.authUsername) this.authUsername.value = '';
        if (this.authPassword) this.authPassword.value = '';
        if (this.authEmail) {
            this.authEmail.value = '';
            this.authEmail.style.display = mode === 'register' ? 'block' : 'none';
        }
        if (this.authMessage) this.authMessage.textContent = '';
        if (this.authModal) this.authModal.style.display = 'flex';
        if (this.authOverlay) this.authOverlay.style.display = 'none';
    }

    closeAuthModal() {
        if (this.authModal) this.authModal.style.display = 'none';
        if (!this.currentUser && this.authOverlay) this.authOverlay.style.display = 'flex';
    }

    openOtpModal(username) {
        this.pendingVerificationUser = username;
        if (this.otpCode) this.otpCode.value = '';
        if (this.otpMessage) this.otpMessage.textContent = '';
        if (this.otpModal) this.otpModal.style.display = 'flex';
    }

    closeOtpModal() {
        if (this.otpModal) this.otpModal.style.display = 'none';
        if (!this.currentUser && this.authOverlay) this.authOverlay.style.display = 'flex';
    }

    async handleOtpVerify() {
        const otpCode = (this.otpCode?.value || '').trim();
        const username = this.pendingVerificationUser;
        if (!username || !otpCode) {
            if (this.otpMessage) this.otpMessage.textContent = 'Enter the 6-digit code.';
            return;
        }

        try {
            const resp = await fetch('/verify-otp', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ username, otp_code: otpCode })
            });
            const data = await resp.json().catch(() => ({}));
            if (resp.ok) {
                if (this.otpMessage) this.otpMessage.textContent = 'Verified. You can now sign in.';
                this.closeOtpModal();
                this.openAuthModal('login');
                return;
            }
            if (this.otpMessage) this.otpMessage.textContent = data.error || 'Verification failed.';
        } catch (e) {
            if (this.otpMessage) this.otpMessage.textContent = 'Verification failed. Try again.';
        }
    }

    async handleOtpResend() {
        const username = this.pendingVerificationUser;
        if (!username) return;
        if (this.otpMessage) this.otpMessage.textContent = 'Resending...';

        try {
            const resp = await fetch('/resend-otp', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ username })
            });
            const data = await resp.json().catch(() => ({}));
            if (resp.ok) {
                if (this.otpMessage) this.otpMessage.textContent = data.message || 'OTP resent.';
                return;
            }
            if (this.otpMessage) this.otpMessage.textContent = data.error || 'Resend failed.';
        } catch (e) {
            if (this.otpMessage) this.otpMessage.textContent = 'Resend failed. Try again.';
        }
    }

    async checkDbHealth() {
        if (!this.dbStatus) return;
        try {
            const resp = await fetch('/health');
            if (!resp.ok) throw new Error('health failed');
            this.dbStatus.textContent = 'DB: connected';
            this.dbStatus.classList.remove('status-bad', 'status-unknown');
            this.dbStatus.classList.add('status-ok');
        } catch (e) {
            this.dbStatus.textContent = 'DB: disconnected';
            this.dbStatus.classList.remove('status-ok', 'status-unknown');
            this.dbStatus.classList.add('status-bad');
        }
    }

    async handleAuthSubmit() {
        const username = (this.authUsername?.value || '').trim();
        const password = (this.authPassword?.value || '').trim();
        const email = (this.authEmail?.value || '').trim();
        if (!username || !password) {
            if (this.authMessage) this.authMessage.textContent = 'Enter username and password.';
            return;
        }

        if (this.authMode === 'register') {
            // try server-side registration first
            try {
                const resp = await fetch('/register', {
                    method: 'POST',
                    headers: { 'Content-Type': 'application/json' },
                    body: JSON.stringify({ username, password, email })
                });
                const data = await resp.json().catch(() => ({}));
                if (resp.ok) {
                    if (this.authMessage) this.authMessage.textContent = data.message || 'Registered. Check email to verify.';
                    this.closeAuthModal();
                    this.openOtpModal(username);
                    return;
                } else {
                    if (data && data.error) {
                        if (this.authMessage) this.authMessage.textContent = data.error;
                        return;
                    }
                }
            } catch (e) {
                // server unreachable — fall back to client-side registration
            }

            // Fallback: client-side local registration (existing behavior)
            if (this.users.find(u => u.username === username)) {
                if (this.authMessage) this.authMessage.textContent = 'Username already exists.';
                return;
            }
            const hash = await this.hashPassword(password);
            this.users.push({ username, passwordHash: hash, isAdmin: false });
            this.saveUsersToStorage();
            this.currentUser = { username, isAdmin: false };
            this.saveCurrentUser();
            this.updateAuthUI();
            this.closeAuthModal();
            this.loadRecordings();
            return;
        }

        // try server-side login first
        try {
            const resp = await fetch('/login', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ username, password })
            });
            const data = await resp.json().catch(() => ({}));
            if (resp.ok && data && data.ok) {
                this.currentUser = { username: data.user.username, isAdmin: !!data.user.isAdmin };
                // save token for API calls
                if (data.token) sessionStorage.setItem('voiceAuthToken', data.token);
                this.saveCurrentUser();
                this.updateAuthUI();
                this.closeAuthModal();
                this.loadRecordings();
                return;
            } else {
                if (data && data.error) {
                    if (this.authMessage) this.authMessage.textContent = data.error;
                    return;
                }
            }
        } catch (e) {
            // server unreachable — fall back to client-side login
        }

        // Fallback: client-side login
        const user = this.users.find(u => u.username === username);
        if (!user) {
            if (this.authMessage) this.authMessage.textContent = 'User not found.';
            return;
        }
        const hash2 = await this.hashPassword(password);
        if (hash2 !== user.passwordHash) {
            if (this.authMessage) this.authMessage.textContent = 'Incorrect password.';
            return;
        }
        this.currentUser = { username: user.username, isAdmin: !!user.isAdmin };
        this.saveCurrentUser();
        this.updateAuthUI();
        this.closeAuthModal();
        this.loadRecordings();
    }

    // Storage helpers
    loadUsersFromStorage() {
        const raw = localStorage.getItem('voiceUsers');
        return raw ? JSON.parse(raw) : [];
    }

    saveUsersToStorage() {
        localStorage.setItem('voiceUsers', JSON.stringify(this.users));
    }

    loadCurrentUser() {
        const raw = sessionStorage.getItem('voiceCurrentUser');
        return raw ? JSON.parse(raw) : null;
    }

    saveCurrentUser() {
        if (this.currentUser) {
            sessionStorage.setItem('voiceCurrentUser', JSON.stringify(this.currentUser));
        } else {
            sessionStorage.removeItem('voiceCurrentUser');
        }
    }

    async hashPassword(password) {
        const enc = new TextEncoder();
        const data = enc.encode(password);
        const hashBuf = await crypto.subtle.digest('SHA-256', data);
        const hashArray = Array.from(new Uint8Array(hashBuf));
        return hashArray.map(b => b.toString(16).padStart(2, '0')).join('');
    }

    updateAuthUI() {
        // when signed out, show overlay and disable controls
        if (!this.currentUser) {
            if (this.authOverlay) this.authOverlay.style.display = 'flex';
            if (this.recordBtn) this.recordBtn.disabled = true;
            if (this.stopBtn) this.stopBtn.disabled = true;
            if (this.saveBtn) this.saveBtn.disabled = true;
            if (this.cancelBtn) this.cancelBtn.disabled = true;
            if (this.btnSettings) this.btnSettings.style.display = 'none';
            if (this.btnAdmin) this.btnAdmin.style.display = 'none';
            if (this.userDisplay) this.userDisplay.textContent = '';
        } else {
            if (this.authOverlay) this.authOverlay.style.display = 'none';
            if (this.recordBtn) this.recordBtn.disabled = false;
            if (this.stopBtn) this.stopBtn.disabled = true;
            if (this.saveBtn) this.saveBtn.disabled = false;
            if (this.cancelBtn) this.cancelBtn.disabled = true;
            if (this.btnSettings) this.btnSettings.style.display = 'block';
            if (this.userDisplay) this.userDisplay.textContent = `Welcome, ${this.currentUser.username}`;
            if (this.btnAdmin) {
                this.btnAdmin.style.display = (this.currentUser.isAdmin) ? 'block' : 'none';
            }
        }
    }
}

// Initialize the app when DOM is ready
let app;
document.addEventListener('DOMContentLoaded', () => {
    app = new VoiceRecorderApp();
});
