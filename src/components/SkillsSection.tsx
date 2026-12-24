import React, { useState, useEffect, useRef, useLayoutEffect } from 'react';
import { useSkills } from '../hooks/useSkills';

export const SkillsSection: React.FC = () => {
  const { skillCategories } = useSkills();
  const [activeId, setActiveId] = useState<string>('');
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
  }, [skillCategories, activeId]);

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

    // On side-by-side layout, launch skills from the vertical center of the active button
    const isDesktopTwoCol = window.innerWidth >= 768;
    setConnectorTop(Math.max(12, Math.min(panelRect.height - 12, relativeCenterY)));
    if (isDesktopTwoCol) {
      const gridMidY = Math.min(panelRect.height * 0.45, 160);
      setSpawnOffsetY(Math.round(relativeCenterY - gridMidY));
    } else {
      setSpawnOffsetY(0);
    }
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

  const handleSelectCategory = (id: string) => {
    setActiveId(id);
    setAnimCycle((n) => n + 1);
  };

  const formatSerial = (index: number) => String(index + 1).padStart(2, '0');

  return (
    <section id="skills">
      <section id="skills-sub" aria-label="Technical Skills">
        <article className="skills active" data-page="skills">
          <header>
            <h2 className="h2 article-title">Technical Skills</h2>
          </header>

          <div ref={stageRef} className="skills-two-panel skills-emerge-stage">
            {/* LEFT HALF: Compact 1-column vertical list of numbered category buttons */}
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
                    onClick={() => handleSelectCategory(category.id)}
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

            {/* RIGHT HALF: Clipped animation stage where subskills emerge horizontally from behind the active button */}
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
              {/* Subtle horizontal launch line aligned with active category button */}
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

                <div className="skills-details-list" role="list">
                  {(activeCategory.skills || []).map((skill, sIdx) => (
                    <div
                      key={`${activeCategory.id}-${skill.id}-${animCycle}`}
                      role="listitem"
                      className="skills-detail-item skills-emerge-item"
                      style={
                        {
                          '--skill-index': Math.min(sIdx, 14),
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
        </article>
      </section>
    </section>
  );
};
