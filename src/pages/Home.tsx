import React, { useState, useEffect } from 'react';
import { useNavigate } from 'react-router-dom';
import { Certificate } from '../types';
import { useCertificates } from '../hooks/useCertificates';
import { useExperiences } from '../hooks/useExperiences';
import { useSiteSettings } from '../hooks/useSiteSettings';
import { Sidebar } from '../components/Sidebar';
import { Navbar } from '../components/Navbar';
import { StickyHeader } from '../components/StickyHeader';
import { About } from '../components/About';
import { Education } from '../components/Education';
import { Skills } from '../components/Skills';
import { Certificates } from '../components/Certificates';
import { Projects } from '../components/Projects';
import { Contact } from '../components/Contact';
import { FullscreenImageModal } from '../components/FullscreenImageModal';
import { AchievementDetailModal } from '../components/AchievementDetailModal';
import { QuickImageOverlay } from '../components/QuickImageOverlay';
import { DemoVideoModal } from '../components/DemoVideoModal';
import { ProjectVideoModal } from '../components/ProjectVideoModal';
import { PdfModal } from '../components/PdfModal';
import { MayuAiAssistant } from '../components/MayuAiAssistant';
import { initEngagementTracker, analytics } from '../services/analytics';
import { useSectionAnalytics } from '../hooks/useSectionAnalytics';
import { startLiveFirestoreSync } from '../services/liveFirestoreSync';

export const Home: React.FC = () => {
  const navigate = useNavigate();
  const { certificates } = useCertificates();
  const { experiences } = useExperiences();
  const { settings } = useSiteSettings();
  const [stickyVisible, setStickyVisible] = useState(false);

  // Apply customized site title when loaded from settings
  useEffect(() => {
    if (settings.siteTitle && settings.siteTitle.trim()) {
      document.title = settings.siteTitle.trim();
    }
  }, [settings.siteTitle]);

  // Initialize real analytics engagement tracking & section observer
  useEffect(() => {
    const cleanup = initEngagementTracker();
    const stopLiveSync = startLiveFirestoreSync();
    return () => {
      cleanup();
      stopLiveSync();
    };
  }, []);

  useSectionAnalytics(['about', 'education', 'skills', 'experience', 'certificates', 'projects', 'contact']);

  // Modals state
  const [achievementCert, setAchievementCert] = useState<Certificate | null>(null);
  const [pdfCert, setPdfCert] = useState<Certificate | null>(null);

  const [fullscreenModal, setFullscreenModal] = useState<{
    isOpen: boolean;
    certificates: Certificate[];
    initialIndex: number;
  }>({
    isOpen: false,
    certificates: [],
    initialIndex: 0,
  });

  const [quickOverlay, setQuickOverlay] = useState<{
    isOpen: boolean;
    items: string[];
    initialIndex: number;
  }>({
    isOpen: false,
    items: [],
    initialIndex: 0,
  });

  const [demoVideo, setDemoVideo] = useState<{
    isOpen: boolean;
    url: string;
    title: string;
  }>({
    isOpen: false,
    url: '',
    title: '',
  });

  const [projectVideo, setProjectVideo] = useState<{
    isOpen: boolean;
    videoSrc: string;
    title: string;
  }>({
    isOpen: false,
    videoSrc: '',
    title: '',
  });

  // Sticky header scroll behavior on desktop and tablet
  useEffect(() => {
    const handleScroll = () => {
      if (window.innerWidth >= 768) {
        setStickyVisible(window.scrollY > 200);
      } else {
        setStickyVisible(false);
      }
    };

    window.addEventListener('scroll', handleScroll);
    window.addEventListener('resize', handleScroll);
    handleScroll();

    return () => {
      window.removeEventListener('scroll', handleScroll);
      window.removeEventListener('resize', handleScroll);
    };
  }, []);

  const scrollToSection = (sectionId: string) => {
    const el = document.getElementById(sectionId);
    if (el) {
      const offsetTop = Math.max(0, el.getBoundingClientRect().top + window.pageYOffset - 96);
      window.scrollTo({ top: offsetTop, behavior: 'smooth' });
    }
  };

  const handleSelectCertificate = (cert: Certificate) => {
    analytics.trackCertificateInteraction(cert.title, 'view_modal');
    setAchievementCert(cert);
  };

  return (
    <>
      <main>
        {/* Sidebar */}
        <Sidebar
          currentView="home"
          onNavigateHome={() => window.scrollTo({ top: 0, behavior: 'smooth' })}
        />

        {/* Main Content Area */}
        <div className="main-content">
          <Navbar onNavigateSection={scrollToSection} isHidden={stickyVisible} />

          <StickyHeader isVisible={stickyVisible} onNavigateSection={scrollToSection} />

          {settings.showAbout !== false && <About />}
          {settings.showEducation !== false && <Education />}
          {settings.showSkills !== false && <Skills />}

          {settings.showExperience !== false && experiences.length > 0 && (
            <section id="experience">
              <article className="resume active" data-page="experience">
                <header>
                  <h2 className="h2 article-title">Experience</h2>
                </header>
                <div className="experience-cards-grid">
                  {experiences.map((exp) => (
                    <div key={exp.id} className="academic-static-card">
                      <div className="academic-card-header">
                        <div className="academic-card-icon" aria-hidden="true">
                          <i className="fas fa-briefcase"></i>
                        </div>
                        <span className="academic-duration">
                          <i className="far fa-calendar-alt" aria-hidden="true"></i>
                          <span>
                            {exp.startDate} – {exp.current ? 'Present' : exp.endDate || 'Present'}
                          </span>
                        </span>
                      </div>
                      <h3 className="academic-degree">{exp.role}</h3>
                      <div className="academic-institution">
                        <i className="fas fa-building" aria-hidden="true"></i>
                        <span>
                          <span className="institution-name">{exp.organization}</span>
                          {exp.location && <span className="institution-loc"> • {exp.location}</span>}
                        </span>
                      </div>
                      {exp.type && (
                        <div className="academic-specialization">
                          <span className="spec-label">Type:</span>{' '}
                          <strong className="spec-value">{exp.type}</strong>
                        </div>
                      )}
                      {exp.description && (
                        <p className="academic-description">{exp.description}</p>
                      )}
                    </div>
                  ))}
                </div>
              </article>
            </section>
          )}

          {settings.showCertificates !== false && (
            <Certificates
              certificates={certificates}
              onSelectCertificate={handleSelectCertificate}
              onViewAll={() => {
                navigate('/certificates');
                window.scrollTo({ top: 0, behavior: 'smooth' });
              }}
            />
          )}

          {settings.showProjects !== false && (
            <Projects
              onOpenVideo={(videoSrc, title) =>
                setProjectVideo({ isOpen: true, videoSrc, title })
              }
            />
          )}

          {settings.showContact !== false && <Contact />}
        </div>
      </main>

      {/* Modals */}
      <PdfModal
        isOpen={Boolean(pdfCert)}
        onClose={() => setPdfCert(null)}
        certificate={pdfCert}
      />

      <FullscreenImageModal
        isOpen={fullscreenModal.isOpen}
        onClose={() => setFullscreenModal((prev) => ({ ...prev, isOpen: false }))}
        certificates={fullscreenModal.certificates}
        initialIndex={fullscreenModal.initialIndex}
        showNavigation={fullscreenModal.certificates[fullscreenModal.initialIndex]?.viewAchievement === true}
      />

      <AchievementDetailModal
        isOpen={Boolean(achievementCert)}
        onClose={() => setAchievementCert(null)}
        certificate={achievementCert}
        onOpenQuickOverlay={(items, index) =>
          setQuickOverlay({ isOpen: true, items, initialIndex: index })
        }
        onOpenDemoVideo={(url, title) =>
          setDemoVideo({ isOpen: true, url, title: title || 'Demo Video' })
        }
        onOpenPdf={(cert) => setPdfCert(cert)}
      />

      <QuickImageOverlay
        isOpen={quickOverlay.isOpen}
        onClose={() => setQuickOverlay((prev) => ({ ...prev, isOpen: false }))}
        items={quickOverlay.items}
        initialIndex={quickOverlay.initialIndex}
      />

      <DemoVideoModal
        isOpen={demoVideo.isOpen}
        onClose={() => setDemoVideo((prev) => ({ ...prev, isOpen: false }))}
        videoUrl={demoVideo.url}
        title={demoVideo.title}
      />

      <ProjectVideoModal
        isOpen={projectVideo.isOpen}
        onClose={() => setProjectVideo((prev) => ({ ...prev, isOpen: false }))}
        videoSrc={projectVideo.videoSrc}
        title={projectVideo.title}
      />

      {/* Floating MAYU AI Portfolio Assistant */}
      {settings.showAiAssistant !== false && (
        <MayuAiAssistant onNavigateSection={scrollToSection} />
      )}
    </>
  );
};
