import React, { useState, useRef } from 'react';
import { Globe, Mail, MapPin, Phone, Send, Loader2 } from 'lucide-react';
import { useSocialLinks } from '../hooks/useSocialLinks';
import { analytics } from '../services/analytics';
import { isSafeHttpOrLocalUrl } from '../utils/drive';

interface FormState {
  name: string;
  email: string;
  subject: string;
  message: string;
  hp_website?: string; // Honeypot field for spam prevention
}

interface SubjectChip {
  label: string;
  icon: string;
}

const SUBJECT_OPTIONS: SubjectChip[] = [
  { label: 'Project Collaboration', icon: 'fas fa-laptop-code' },
  { label: 'Internship', icon: 'fas fa-user-graduate' },
  { label: 'Job Opportunity', icon: 'fas fa-briefcase' },
  { label: 'Technical Discussion', icon: 'fas fa-comments' },
  { label: 'Research Discussion', icon: 'fas fa-book-open' },
  { label: 'Freelance', icon: 'fas fa-rocket' },
  { label: 'General Enquiry', icon: 'fas fa-envelope-open-text' },
  { label: 'Other', icon: 'fas fa-pen' },
];

const CONVERSATION_PROMPTS: string[] = [
  'Have a project idea?',
  'Looking for someone to collaborate with?',
  'Want to discuss an opportunity?',
  'Just want to say hello?',
];

export const ContactSection: React.FC = () => {
  const { socialLinks } = useSocialLinks();
  const [formData, setFormData] = useState<FormState>({
    name: '',
    email: '',
    subject: '',
    message: '',
    hp_website: '',
  });
  const [selectedChip, setSelectedChip] = useState<string>('');
  const customSubjectRef = useRef<HTMLInputElement>(null);

  const [isSubmitting, setIsSubmitting] = useState<boolean>(false);
  const [submissionStatus, setSubmissionStatus] = useState<'idle' | 'success' | 'warning' | 'error'>('idle');
  const [feedbackMessage, setFeedbackMessage] = useState<string>('');
  const [showDirectMailFallback, setShowDirectMailFallback] = useState<boolean>(false);
  const lastSubmittedSignatureRef = React.useRef<{ signature: string; at: number } | null>(null);
  const submitLockRef = React.useRef<boolean>(false);

  const handleSocialClick = (platform: string, url: string) => {
    analytics.trackSocialClick(platform, url);
  };

  const handleSelectSubjectChip = (label: string) => {
    setSelectedChip(label);
    if (label === 'Other') {
      setFormData((prev) => ({
        ...prev,
        subject: SUBJECT_OPTIONS.some((o) => o.label === prev.subject) ? '' : prev.subject,
      }));
      window.setTimeout(() => {
        customSubjectRef.current?.focus();
      }, 30);
    } else {
      setFormData((prev) => ({ ...prev, subject: label }));
    }

    if (submissionStatus === 'error') {
      setSubmissionStatus('idle');
      setFeedbackMessage('');
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();

    if (submitLockRef.current || isSubmitting) {
      return;
    }

    // Honeypot check
    if (formData.hp_website) {
      return;
    }

    // Validation
    const trimmedName = formData.name.trim();
    if (!trimmedName || trimmedName.length < 2) {
      setSubmissionStatus('error');
      setFeedbackMessage('Please enter your full name (minimum 2 characters).');
      return;
    }

    const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
    const trimmedEmail = formData.email.trim();
    if (!trimmedEmail || !emailRegex.test(trimmedEmail)) {
      setSubmissionStatus('error');
      setFeedbackMessage('Please provide a valid email address so I can get back to you.');
      return;
    }

    const rawSubject = formData.subject.trim();
    if (selectedChip === 'Other' && rawSubject && rawSubject.length < 2) {
      setSubmissionStatus('error');
      setFeedbackMessage('Custom subject must be at least 2 characters, or choose another topic.');
      return;
    }
    const trimmedSubject = rawSubject || 'General Portfolio Inquiry';

    const trimmedMessage = formData.message.trim();
    if (!trimmedMessage || trimmedMessage.length < 5) {
      setSubmissionStatus('error');
      setFeedbackMessage('Please write a message with at least 5 characters.');
      return;
    }

    const currentSignature = `${trimmedEmail.toLowerCase()}|${trimmedSubject.toLowerCase()}|${trimmedMessage}`;
    if (
      lastSubmittedSignatureRef.current &&
      lastSubmittedSignatureRef.current.signature === currentSignature &&
      Date.now() - lastSubmittedSignatureRef.current.at < 10000
    ) {
      setSubmissionStatus('error');
      setFeedbackMessage('Your message was just sent. Please wait a moment before sending the exact same message again.');
      return;
    }

    try {
      submitLockRef.current = true;
      setIsSubmitting(true);
      setSubmissionStatus('idle');
      setFeedbackMessage('');
      setShowDirectMailFallback(false);

      const res = await fetch('/api/public/contact', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          name: trimmedName,
          email: trimmedEmail,
          subject: trimmedSubject,
          message: trimmedMessage,
          hp_website: formData.hp_website || '',
        }),
      });

      const data = await res.json().catch(() => ({}));

      if (!res.ok || !data.success) {
        throw new Error(data.error || 'Failed to submit message. Please try again.');
      }

      lastSubmittedSignatureRef.current = { signature: currentSignature, at: Date.now() };
      const emailConfirmed = data.emailSent === true || data.emailStatus === 'sent';
      if (emailConfirmed) {
        setSubmissionStatus('success');
        setFeedbackMessage(
          data.message ||
            'Your message has been delivered to mayurhr57@gmail.com and saved in Mayur\'s inbox.'
        );
        setShowDirectMailFallback(false);
        analytics.trackContactSubmit('success', trimmedSubject);
        setFormData({ name: '', email: '', subject: '', message: '', hp_website: '' });
        setSelectedChip('');
      } else if (data.emailStatus === 'failed') {
        setSubmissionStatus('warning');
        setFeedbackMessage(
          data.message ||
            'Your message was saved in the Admin inbox, but email delivery failed right now. Please try emailing Mayur directly below.'
        );
        setShowDirectMailFallback(true);
        analytics.trackContactSubmit('error', trimmedSubject);
      } else {
        setSubmissionStatus('warning');
        setFeedbackMessage(
          data.message ||
            'Your message was saved in the Admin inbox, but server email delivery is not configured yet. You can also send it directly via email below.'
        );
        setShowDirectMailFallback(true);
        analytics.trackContactSubmit('error', trimmedSubject);
      }
    } catch (err: any) {
      setSubmissionStatus('error');
      setFeedbackMessage(err.message || 'An error occurred while sending. Please try again.');
      setShowDirectMailFallback(true);
      analytics.trackContactSubmit('error', trimmedSubject);
    } finally {
      submitLockRef.current = false;
      setIsSubmitting(false);
    }
  };

  const renderSocialIcon = (link: { icon: string; platform: string; url?: string }) => {
    const key = `${link.platform || ''} ${link.icon || ''} ${link.url || ''}`.toLowerCase();

    if (key.includes('leetcode')) {
      return (
        <svg
          role="img"
          viewBox="0 0 24 24"
          width="17"
          height="17"
          fill="currentColor"
          xmlns="http://www.w3.org/2000/svg"
          aria-hidden="true"
        >
          <path d="M13.483 0a1.374 1.374 0 0 0-.961.438L7.116 6.226l-3.854 4.126a5.266 5.266 0 0 0-1.209 2.104 5.35 5.35 0 0 0-.125.513 5.527 5.527 0 0 0 .062 2.362 5.83 5.83 0 0 0 .349 1.017 5.938 5.938 0 0 0 1.271 1.818l4.277 4.193.039.038c2.248 2.165 5.852 2.133 8.063-.074l2.396-2.392c.54-.54.54-1.414.003-1.955a1.378 1.378 0 0 0-1.951-.003l-2.396 2.392a3.021 3.021 0 0 1-4.205.038l-.02-.019-4.276-4.193c-.652-.64-.972-1.469-.948-2.263a2.68 2.68 0 0 1 .066-.523 2.545 2.545 0 0 1 .619-1.164L9.13 8.114c1.058-1.134 3.204-1.27 4.43-.278l3.501 2.831c.593.48 1.461.387 1.94-.207a1.384 1.384 0 0 0-.207-1.943l-3.5-2.831c-.8-.647-1.766-1.045-2.774-1.202l2.015-2.158A1.384 1.384 0 0 0 13.483 0zm-2.866 12.815a1.38 1.38 0 0 0-1.38 1.382 1.38 1.38 0 0 0 1.38 1.382H20.79a1.38 1.38 0 0 0 1.38-1.382 1.38 1.38 0 0 0-1.38-1.382z" />
        </svg>
      );
    }

    if (key.includes('linkedin')) {
      return <i className="fab fa-linkedin-in" aria-hidden="true"></i>;
    }
    if (key.includes('github')) {
      return <i className="fab fa-github" aria-hidden="true"></i>;
    }
    if (key.includes('instagram')) {
      return <i className="fab fa-instagram" aria-hidden="true"></i>;
    }
    if (key.includes('whatsapp') || key.includes('wa.me')) {
      return <i className="fab fa-whatsapp" aria-hidden="true"></i>;
    }
    if (key.includes('twitter') || key.includes('x.com')) {
      return <i className="fab fa-x-twitter" aria-hidden="true"></i>;
    }
    if (key.includes('youtube')) {
      return <i className="fab fa-youtube" aria-hidden="true"></i>;
    }
    if (key.includes('location') || key.includes('maps.google') || key.includes('google.com/maps')) {
      return <MapPin size={17} strokeWidth={2} aria-hidden="true" />;
    }
    if (key.includes('mail') || key.includes('email') || key.startsWith('mailto:') || key.includes('mailto:')) {
      return <Mail size={17} strokeWidth={2} aria-hidden="true" />;
    }
    if (key.includes('call') || key.includes('phone') || key.includes('tel:')) {
      return <Phone size={17} strokeWidth={2} aria-hidden="true" />;
    }
    if (link.icon && (link.icon.startsWith('fa-') || link.icon.startsWith('fab ') || link.icon.startsWith('fas ') || link.icon.startsWith('far '))) {
      return <i className={link.icon} aria-hidden="true"></i>;
    }

    return <Globe size={17} strokeWidth={2} aria-hidden="true" />;
  };

  return (
    <section id="contact" className="contact-crisp-section">
      <article className="about active contact-crisp-article" data-page="about">
        {/* Section Header */}
        <header style={{ marginBottom: '20px' }}>
          <h2 className="h2 article-title">Get In Touch</h2>
        </header>

        {/* Two-Column Crisp Layout */}
        <div className="contact-two-column-layout contact-compact-layout">
          {/* LEFT SIDE: Crisp Message Form Panel */}
          <div className="contact-form-panel contact-compact-panel">
            <h3 className="contact-compact-title">Send a Message</h3>

            <form onSubmit={handleSubmit} noValidate className="contact-compact-form">
              {/* Honeypot field */}
              <div style={{ display: 'none' }} aria-hidden="true">
                <input
                  type="text"
                  name="hp_website"
                  value={formData.hp_website}
                  onChange={(e) => setFormData({ ...formData, hp_website: e.target.value })}
                  tabIndex={-1}
                  autoComplete="off"
                />
              </div>

              {/* Row 1: Name and Email */}
              <div className="contact-compact-row">
                <div>
                  <label htmlFor="contact-name" className="contact-compact-label">
                    Your Name <span className="contact-req">*</span>
                  </label>
                  <input
                    id="contact-name"
                    type="text"
                    required
                    value={formData.name}
                    onChange={(e) => setFormData({ ...formData, name: e.target.value })}
                    placeholder="e.g. John Doe"
                    className="contact-compact-input"
                  />
                </div>

                <div>
                  <label htmlFor="contact-email" className="contact-compact-label">
                    Your Email <span className="contact-req">*</span>
                  </label>
                  <input
                    id="contact-email"
                    type="email"
                    required
                    value={formData.email}
                    onChange={(e) => setFormData({ ...formData, email: e.target.value })}
                    placeholder="e.g. john@example.com"
                    className="contact-compact-input"
                  />
                </div>
              </div>

              {/* Subject Chips */}
              <div>
                <span className="contact-compact-label">
                  Subject <span style={{ color: 'var(--light-gray-70)', fontWeight: 400, fontSize: '0.78rem' }}>(optional)</span>
                </span>

                <div
                  className="subject-chips-row"
                  role="radiogroup"
                  aria-label="Subject topic options"
                >
                  {SUBJECT_OPTIONS.map((option) => {
                    const isSelected =
                      selectedChip === option.label ||
                      (option.label !== 'Other' &&
                        formData.subject.trim().toLowerCase() === option.label.toLowerCase());
                    return (
                      <button
                        key={option.label}
                        type="button"
                        role="radio"
                        aria-checked={isSelected}
                        className={`subject-chip-btn ${isSelected ? 'active' : ''}`}
                        onClick={() => handleSelectSubjectChip(option.label)}
                      >
                        <i className={option.icon} aria-hidden="true"></i>
                        <span>{option.label}</span>
                      </button>
                    );
                  })}
                </div>

                {selectedChip === 'Other' && (
                  <input
                    ref={customSubjectRef}
                    id="contact-subject"
                    type="text"
                    value={formData.subject}
                    onChange={(e) => setFormData({ ...formData, subject: e.target.value })}
                    placeholder="Type your custom subject (optional)..."
                    className="contact-compact-input"
                    style={{ marginTop: '8px' }}
                    aria-label="Custom subject"
                  />
                )}
              </div>

              {/* Message Textarea */}
              <div className="contact-message-field">
                <label htmlFor="contact-message" className="contact-compact-label">
                  Message <span className="contact-req">*</span>
                </label>
                <textarea
                  id="contact-message"
                  rows={4}
                  required
                  value={formData.message}
                  onChange={(e) => setFormData({ ...formData, message: e.target.value })}
                  placeholder="Write your message here..."
                  className="contact-compact-input contact-compact-textarea"
                />
              </div>

              {/* Accent Submit Button */}
              <div className="contact-submit-row">
                <button
                  type="submit"
                  disabled={isSubmitting}
                  className="contact-compact-submit"
                >
                  {isSubmitting ? (
                    <>
                      <Loader2 size={16} className="contact-btn-spin" aria-hidden="true" />
                      <span>Sending...</span>
                    </>
                  ) : (
                    <>
                      <Send size={16} aria-hidden="true" />
                      <span>Send Message</span>
                    </>
                  )}
                </button>
              </div>
            </form>

            {/* Feedback Banner */}
            {submissionStatus !== 'idle' && (
              <div
                role={submissionStatus === 'success' ? 'status' : 'alert'}
                className={`contact-feedback-banner ${submissionStatus}`}
                style={{ flexDirection: 'column', alignItems: 'flex-start', gap: '8px' }}
              >
                <div style={{ display: 'flex', alignItems: 'flex-start', gap: '8px' }}>
                  <i
                    className={
                      submissionStatus === 'success'
                        ? 'fas fa-check-circle'
                        : submissionStatus === 'warning'
                        ? 'fas fa-exclamation-circle'
                        : 'fas fa-exclamation-triangle'
                    }
                    aria-hidden="true"
                    style={{ marginTop: '2px', flexShrink: 0 }}
                  ></i>
                  <span>{feedbackMessage}</span>
                </div>
                {showDirectMailFallback && (
                  <a
                    href={`mailto:mayurhr57@gmail.com?subject=${encodeURIComponent(
                      formData.subject.trim() || 'Portfolio Inquiry'
                    )}&body=${encodeURIComponent(
                      `Hi Mayur,\n\nName: ${formData.name.trim()}\nEmail: ${formData.email.trim()}\n\n${formData.message.trim()}`
                    )}`}
                    style={{
                      display: 'inline-flex',
                      alignItems: 'center',
                      gap: '6px',
                      color: '#ffdb70',
                      fontSize: '0.8rem',
                      fontWeight: 600,
                      textDecoration: 'underline',
                    }}
                  >
                    <i className="fas fa-envelope" aria-hidden="true"></i>
                    <span>Send directly to mayurhr57@gmail.com</span>
                  </a>
                )}
              </div>
            )}
          </div>

          {/* RIGHT SIDE: Have Something in Mind? & Connect With Me */}
          <div
            className="contact-prompts-card contact-compact-side"
            role="region"
            aria-label="Conversation prompts and social links"
          >
            {/* Subtle decorative floating conversation icons */}
            <div className="contact-floating-decor" aria-hidden="true">
              <span className="contact-float-bubble bubble-a">
                <i className="fas fa-comment-dots"></i>
              </span>
              <span className="contact-float-bubble bubble-b">
                <i className="fas fa-paper-plane"></i>
              </span>
              <span className="contact-float-bubble bubble-c">
                <i className="fas fa-envelope"></i>
              </span>
              <span className="contact-float-dot dot-a"></span>
              <span className="contact-float-dot dot-b"></span>
              <span className="contact-float-dot dot-c"></span>
            </div>

            <div className="contact-prompts-content">
              <div className="contact-prompts-header">
                <span className="contact-prompts-dot" aria-hidden="true"></span>
                <h3 className="contact-prompts-heading">Have something in mind?</h3>
              </div>
              <ul className="contact-prompts-list">
                {CONVERSATION_PROMPTS.map((prompt) => (
                  <li key={prompt} className="contact-prompt-item">
                    <i className="fas fa-comment-dots" aria-hidden="true"></i>
                    <span>{prompt}</span>
                  </li>
                ))}
              </ul>
            </div>

            <div className="contact-prompts-connect">
              <div className="contact-connect-heading-row">
                <i className="fas fa-share-nodes" aria-hidden="true"></i>
                <h4>Connect With Me</h4>
              </div>

              <div className="contact-social-grid" role="list" aria-label="Social links">
                {socialLinks
                  .filter((link) => link.isActive !== false && isSafeHttpOrLocalUrl(link.url))
                  .map((link) => (
                    <a
                      key={link.id}
                      role="listitem"
                      href={link.url}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="contact-social-tile"
                      title={link.title || link.platform}
                      aria-label={link.title || link.platform}
                      onClick={() => handleSocialClick(link.platform, link.url)}
                    >
                      {renderSocialIcon(link)}
                    </a>
                  ))}
              </div>
            </div>
          </div>
        </div>
      </article>
    </section>
  );
};
