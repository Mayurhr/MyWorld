import React, { useState, useEffect, useRef, useLayoutEffect } from 'react';
import { useSkills } from '../hooks/useSkills';

export const SkillsSection: React.FC = () => {
  const { skillCategories } = useSkills();
  const [activeId, setActiveId] = useState<string>('');
  const [mobileOpenId, setMobileOpenId] = useState<string>('');
  const [animCycle, setAnimCycle] = useState<number>(0);
  const [spawnOffsetY, setSpawnOffsetY] = useState<number>(0);
  const [connectorTop, setConnectorTop] = useState<number>(22);

  const stageRef = useRef<HTMLDivElement>(null);
  const rightPanelRef = useRef<HTMLDivElement>(null);
  const buttonRefs = useRef<Record<string, HTMLButtonElement | null>>({});

  useEffect(() => {
    if (!skillCategories || skillCategories.length === 0) return;
    const stillExists = skillCategories.some((c) => c.id === activeId);
    if (!stillExists) {
      setActiveId(skillCategories[0].id);
      setAnimCycle((n) => n + 1);
    }
    if (mobileOpenId && !skillCategories.some((c) => c.id === mobileOpenId)) {
      setMobileOpenId('');
    }
  }, [skillCategories, activeId, mobileOpenId]);

  const activeIndex = Math.max(
    0,
    skillCategories.findIndex((c) => c.id === activeId)
  );
  const activeCategory = skillCategories[activeIndex] || skillCategories[0];

  const measureOrigin = () => {
    if (!activeCategory) return;
    const btn = buttonRefs.current[activeCategory.id];
    const panel = rightPanelRef.current;
    if (!btn || !panel) return;

    const btnRect = btn.getBoundingClientRect();
    const panelRect = panel.getBoundingClientRect();
    const btnCenterY = btnRect.top + btnRect.height / 2;
    const relativeCenterY = btnCenterY - panelRect.top;

    setConnectorTop(Math.max(12, Math.min(Math.max(panelRect.height - 12, 12), relativeCenterY)));
    const panelMidY = Math.min(panelRect.height * 0.42, 150);
    setSpawnOffsetY(Math.round(relativeCenterY - panelMidY));
  };

  useLayoutEffect(() => {
    measureOrigin();
  }, [activeCategory?.id, animCycle, skillCategories.length]);

  useEffect(() => {
    const onResize = () => measureOrigin();
    window.addEventListener('resize', onResize);
    return () => window.removeEventListener('resize', onResize);
  }, [activeCategory?.id]);

  if (!skillCategories || skillCategories.length === 0) return null;

  const handleDesktopSelectCategory = (id: string) => {
    setActiveId(id);
    setAnimCycle((n) => n + 1);
  };

  const handleMobileToggleCategory = (id: string) => {
    setMobileOpenId((prev) => (prev === id ? '' : id));
  };

  const formatSerial = (index: number) => String(index + 1).padStart(2, '0');

  return (
    <section id="skills">
      <section id="skills-sub" aria-label="Technical Skills">
        <article className="skills active" data-page="skills">
          <header>
            <h2 className="h2 article-title">Technical Skills</h2>
          </header>

          {/* DESKTOP & LAPTOP (>= 768px): Two-Panel Layout with Single-Column Vertical Subskills */}
          <div ref={stageRef} className="skills-two-panel skills-emerge-stage skills-desktop-view">
            <div
              className="skills-categories-panel"
              role="tablist"
              aria-label="Skill categories"
              aria-orientation="vertical"
            >
              {skillCategories.map((category, idx) => {
                const isSelected = category.id === activeCategory.id;
                return (
                  <button
                    key={category.id}
                    ref={(el) => {
                      buttonRefs.current[category.id] = el;
                    }}
                    type="button"
                    role="tab"
                    id={`skill-tab-${category.id}`}
                    aria-selected={isSelected}
                    aria-controls={`skill-panel-${category.id}`}
                    className={`skills-category-nav-btn ${isSelected ? 'is-active' : ''}`}
                    onClick={() => handleDesktopSelectCategory(category.id)}
                  >
                    <span className="skills-cat-serial">{formatSerial(idx)}</span>
                    <span className="skills-cat-icon" aria-hidden="true">
                      <i className={category.icon || 'fas fa-code'}></i>
                    </span>
                    <span className="skills-cat-name">{category.name}</span>
                    <i
                      className="fas fa-chevron-right skills-cat-arrow"
                      aria-hidden="true"
                    ></i>
                  </button>
                );
              })}
            </div>

            <div
              ref={rightPanelRef}
              id={`skill-panel-${activeCategory.id}`}
              role="tabpanel"
              aria-labelledby={`skill-tab-${activeCategory.id}`}
              className="skills-details-panel skills-emerge-panel"
              style={
                {
                  '--connector-top': `${connectorTop}px`,
                  '--spawn-offset-y': `${spawnOffsetY}px`,
                } as React.CSSProperties
              }
            >
              <div
                key={`beam-${activeCategory.id}-${animCycle}`}
                className="skills-launch-beam"
                aria-hidden="true"
              />

              <div
                key={`${activeCategory.id}-${animCycle}`}
                className="skills-details-inner"
              >
                <div className="skills-details-header">
                  <span className="skills-details-serial">
                    {formatSerial(activeIndex)}
                  </span>
                  <h3 className="skills-details-title">{activeCategory.name}</h3>
                </div>

                {/* Single vertical column — one subskill per row */}
                <div className="skills-details-list skills-vertical-list" role="list">
                  {(activeCategory.skills || []).map((skill, sIdx) => (
                    <div
                      key={`${activeCategory.id}-${skill.id}-${animCycle}`}
                      role="listitem"
                      className="skills-detail-item skills-emerge-item skills-vertical-row"
                      style={
                        {
                          '--skill-index': Math.min(sIdx, 18),
                        } as React.CSSProperties
                      }
                    >
                      <span className="skills-detail-item-icon" aria-hidden="true">
                        {skill.icon ? (
                          <i className={skill.icon}></i>
                        ) : (
                          <i className="fas fa-check-circle"></i>
                        )}
                      </span>
                      <span className="skills-detail-item-name">{skill.name}</span>
                    </div>
                  ))}
                </div>
              </div>
            </div>
          </div>

          {/* MOBILE (< 768px): Full-Width Expandable Accordion with Responsive 2–4 Column Subskills */}
          <div
            className="skills-mobile-accordion"
            aria-label="Skill categories"
          >
            {skillCategories.map((category, idx) => {
              const isExpanded = mobileOpenId === category.id;
              return (
                <div
                  key={`mobile-${category.id}`}
                  className={`skills-accordion-item ${isExpanded ? 'is-expanded' : ''}`}
                >
                  <button
                    type="button"
                    aria-expanded={isExpanded}
                    aria-controls={`mobile-skill-panel-${category.id}`}
                    className={`skills-accordion-trigger ${isExpanded ? 'is-active' : ''}`}
                    onClick={() => handleMobileToggleCategory(category.id)}
                  >
                    <span className="skills-cat-serial">{formatSerial(idx)}</span>
                    <span className="skills-cat-icon" aria-hidden="true">
                      <i className={category.icon || 'fas fa-code'}></i>
                    </span>
                    <span className="skills-cat-name">{category.name}</span>
                    <i
                      className="fas fa-chevron-right skills-accordion-arrow"
                      aria-hidden="true"
                    ></i>
                  </button>

                  <div
                    id={`mobile-skill-panel-${category.id}`}
                    className="skills-accordion-collapse"
                    aria-hidden={!isExpanded}
                  >
                    <div className="skills-accordion-collapse-inner">
                      <div className="skills-mobile-subgrid" role="list">
                        {(category.skills || []).map((skill) => (
                          <div
                            key={`mobile-${category.id}-${skill.id}`}
                            role="listitem"
                            className="skills-mobile-badge"
                          >
                            <span className="skills-detail-item-icon" aria-hidden="true">
                              {skill.icon ? (
                                <i className={skill.icon}></i>
                              ) : (
                                <i className="fas fa-check-circle"></i>
                              )}
                            </span>
                            <span className="skills-mobile-badge-name">{skill.name}</span>
                          </div>
                        ))}
                      </div>
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        </article>
      </section>
    </section>
  );
};
