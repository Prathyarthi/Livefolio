"use client";
import { resolveAccentColor, accentRootStyle } from "@/features/templates/template-accent-palettes";
import { stripRichTextToPlain } from "@/lib/rich-text";

import type { PortfolioData } from "../types";
import { getTemplateSectionLayout } from "../section-layouts";
import {
  renderSections,
  resolveSectionLayout,
  type ReorderableSectionKey,
} from "../section-order";
import { Trophy } from "lucide-react";
import { cn } from "@/lib/utils";
import { CollapsibleList } from "../collapsible-list";
import { ArticleSourceLabel, RichText,
  DescriptionBlock,
  TechChip,
  TemplateNavbar,
  buildTemplateSections,
  SocialPills,
  HeroProfileButtons,
  hasNonHeroSocialProfiles,
  ContactChips,
  CustomSectionItems,
  ProfileLinksSection,
  PROJECT_CARD,
  PROJECT_CARD_TITLE,
  TEMPLATE_CONTAINER,
  getSectionLabels,
} from "../shared";
import { TemplateProjectPreview } from "@/components/template-project-preview";
import { formatDate, formatDateRange, groupSkillsByCategory, sortExperiencesNewestFirst } from "../utils";
import { GitHubContributionHeatmap, parseContributionCalendar } from "../github-contribution-heatmap";
import { motion } from "motion/react";
import { LinkedInSection } from "@/features/templates/components/linkedin-section";


export function CitrusTemplate({ data }: { data: PortfolioData }) {
  const {
    portfolio,
    experiences: experiencesRaw,
    educations,
    skills,
    projects,
    articles,
    socialProfiles,
    certifications,
    achievements,
    customSections,
    livePreviewProjectIds,
  } = data;
  const experiences = sortExperiencesNewestFirst(experiencesRaw);
  const primaryColor = resolveAccentColor("citrus", portfolio.customization);
  const labels = getSectionLabels(portfolio.customization);
  const { hasProfiles, navbarEnabled, sections } = buildTemplateSections(data);
  const groupedSkills = groupSkillsByCategory(skills);

  const githubProfile = socialProfiles.find((p) => p.platform.toLowerCase() === "github");
  const githubStats = githubProfile?.cachedStats as Record<string, unknown> | null;
  const contributionCalendar = parseContributionCalendar(githubStats?.contributionCalendar);

  const resolved = resolveSectionLayout(
    getTemplateSectionLayout("citrus"),
    portfolio.customization,
  );
  const linkedinSection = data.linkedin ? (
    <LinkedInSection
      data={data.linkedin}
      heading={<h2 className="mb-10 text-4xl font-black text-[#264653] uppercase tracking-tight">{labels.linkedin}</h2>}
      classes={{
            aboutList: "space-y-2 pl-5 text-xl font-medium text-[#264653]/80 marker:text-[var(--lf-accent)]",
            aboutParagraph: "text-xl leading-relaxed text-[#264653]/80 font-medium",
            postList: "list-disc space-y-2 pl-5 text-lg font-black text-[#264653] uppercase",
            postParagraph: "text-lg font-black text-[#264653] uppercase",
            descriptionParagraph: "text-lg text-[#264653]/80",
            descriptionList: "space-y-2 pl-5 text-lg text-[#264653]/80 marker:text-[var(--lf-accent)]",
          card: "bg-white border-4 border-[#264653] p-6 rounded-xl shadow-[8px_8px_0_0_var(--lf-accent)]",
          title: "text-2xl font-black text-[#264653] uppercase",
          text: "text-[#264653]/90 text-lg leading-relaxed font-medium",
          muted: "font-bold uppercase tracking-widest text-[#264653]",
          chip: "bg-[#FFFCF2] border-2 border-[#264653] px-3 py-1.5 text-sm font-bold text-[#264653]",
          link: "text-sm font-black uppercase tracking-widest text-[var(--lf-accent)] hover:underline",
          section: "scroll-mt-32 max-w-4xl",
      }}
    />
  ) : null;

  const blocks: Partial<Record<ReorderableSectionKey, React.ReactNode>> = {
    about: portfolio.summary && (
                <section key="about" id="about" className="scroll-mt-32 relative">
                  <div className="absolute -left-8 top-0 bottom-0 w-2 bg-[color-mix(in_srgb,var(--lf-accent)_50%,white)]" />
                  <h2 className="mb-6 text-4xl font-black text-[#264653] uppercase tracking-tight">{labels.about}</h2>
                  <DescriptionBlock
                    text={portfolio.summary}
                    paragraphClassName="text-xl leading-relaxed text-[#264653]/80 font-medium"
                    listClassName="space-y-2 pl-5 text-xl font-medium text-[#264653]/80 marker:text-[var(--lf-accent)]"
                  />
                </section>
              ),
    projects: projects.length > 0 && (
                <section key="projects" id="work" className="scroll-mt-32">
                  <h2 className="mb-12 text-4xl font-black text-[#264653] uppercase tracking-tight">{labels.projects}</h2>
                  <CollapsibleList initial={4} wrapperClassName={cn("grid min-w-0 grid-cols-1 gap-12", "@lg:grid-cols-2")} buttonClassName="mt-12 mx-auto bg-[#264653] text-white px-8 py-3 font-bold uppercase tracking-widest hover:bg-[var(--lf-accent)] transition-colors">
                    {projects.map((project) => (
                      <article key={project.id} className={cn(PROJECT_CARD, "group relative")}>
                        <div className="absolute inset-0 bg-[color-mix(in_srgb,var(--lf-accent)_50%,white)] translate-x-3 translate-y-3 rounded-2xl transition-transform group-hover:translate-x-4 group-hover:translate-y-4" />
                        <div className="relative flex flex-col overflow-hidden rounded-2xl border-4 border-[#264653] bg-white h-full">
                          <TemplateProjectPreview templateId="citrus"
                            liveUrl={project.liveUrl ?? null}
                            imageUrl={project.imageUrl ?? null}
                            projectId={project.id}
                            livePreviewProjectIds={livePreviewProjectIds}
                            alt={stripRichTextToPlain(project.title)}
                            containerClassName="overflow-hidden border-b-4 border-[#264653] bg-[#264653]/10"
                            className="h-full w-full object-cover object-top transition-transform duration-500 group-hover:scale-105"
                           accentColor={primaryColor} />
                          <div className="p-8 flex-1 flex flex-col">
                            <h3 className={cn(PROJECT_CARD_TITLE, "text-2xl font-black text-[#264653] mb-4 uppercase")}><RichText text={project.title} /></h3>
                            {project.description && (
                              <DescriptionBlock
                                text={project.description}
                                paragraphClassName="mb-6 text-lg text-[#264653]/80"
                                listClassName="mb-6 space-y-2 pl-5 text-lg text-[#264653]/80 marker:text-[var(--lf-accent)]"
                              />
                            )}
                            <div className="flex flex-wrap gap-2 mb-8">
                              {project.techStack.map((tech) => (
                                <TechChip
                                  key={tech}
                                  name={tech}
                                  className="bg-[#FFFCF2] border-2 border-[#264653] px-3 py-1 text-xs font-bold text-[#264653] uppercase tracking-wider"
                                />
                              ))}
                            </div>
                            <div className="mt-auto flex gap-4">
                              {project.liveUrl && (
                                <a href={project.liveUrl} data-lf-track="project_live" data-lf-label={stripRichTextToPlain(project.title)} data-lf-id={project.id} target="_blank" rel="noreferrer" className="bg-[var(--lf-accent)] text-white px-5 py-2 font-bold uppercase tracking-wider border-2 border-[#264653] hover:bg-[color-mix(in_srgb,var(--lf-accent)_50%,white)] hover:text-[#264653] transition-colors">
                                  Live Demo
                                </a>
                              )}
                              {project.sourceUrl && (
                                <a href={project.sourceUrl} data-lf-track="project_source" data-lf-label={stripRichTextToPlain(project.title)} data-lf-id={project.id} target="_blank" rel="noreferrer" className="bg-white text-[#264653] px-5 py-2 font-bold uppercase tracking-wider border-2 border-[#264653] hover:bg-[#264653] hover:text-white transition-colors">
                                  Source
                                </a>
                              )}
                            </div>
                          </div>
                        </div>
                      </article>
                    ))}
                  </CollapsibleList>
                </section>
              ),
    experience: experiences.length > 0 && (
                <section key="experience" id="experience" className="scroll-mt-32 max-w-6xl">
                  <h2 className="mb-12 text-4xl font-black text-[#264653] uppercase tracking-tight">{labels.experience}</h2>
                  <CollapsibleList initial={4} wrapperClassName="space-y-8" buttonClassName="mt-12 bg-[#264653] text-white px-8 py-3 font-bold uppercase tracking-widest hover:bg-[var(--lf-accent)] transition-colors">
                    {experiences.map((exp) => (
                      <div key={exp.id} className="relative bg-white border-4 border-[#264653] p-8 rounded-xl shadow-[8px_8px_0_0_var(--lf-accent)]">
                        <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 mb-6 border-b-4 border-[#264653]/10 pb-6">
                          <div>
                            <h3 className="text-2xl font-black text-[#264653] uppercase"><RichText text={exp.role} /></h3>
                            <p className="text-xl font-bold text-[var(--lf-accent)] mt-1"><RichText text={exp.company} /></p>
                          </div>
                          {formatDateRange(exp.startDate, exp.endDate, exp.startDatePrecision, exp.endDatePrecision) && (
                            <span className="bg-[color-mix(in_srgb,var(--lf-accent)_50%,white)] text-[#264653] px-4 py-2 font-bold uppercase tracking-widest border-2 border-[#264653] rounded">
                              {formatDateRange(exp.startDate, exp.endDate, exp.startDatePrecision, exp.endDatePrecision)}
                            </span>
                          )}
                        </div>
                        {exp.description && (
                          <DescriptionBlock text={exp.description} paragraphClassName="text-[#264653]/90 text-lg leading-relaxed font-medium" />
                        )}
                      </div>
                    ))}
                  </CollapsibleList>
                </section>
              ),
    education: educations.length > 0 && (
                  <section key="education" className="scroll-mt-32">
                    <h2 className="mb-10 text-4xl font-black text-[#264653] uppercase tracking-tight">{labels.education}</h2>
                    <CollapsibleList initial={3} wrapperClassName="space-y-6" buttonClassName="mt-8 bg-[#264653] text-white px-8 py-3 font-bold uppercase tracking-widest hover:bg-[var(--lf-accent)] transition-colors">
                      {educations.map((edu) => (
                        <div key={edu.id} className="bg-white border-4 border-[#264653] p-6 rounded-xl shadow-[6px_6px_0_0_#264653]">
                          <h3 className="text-xl font-black text-[#264653] uppercase">
                            <RichText text={edu.degree} /> {edu.field ? `in ${stripRichTextToPlain(edu.field)}` : ""}
                          </h3>
                          <p className="text-lg font-bold text-[var(--lf-accent)] mt-2"><RichText text={edu.institution} /></p>
                          <p className="mt-4 text-sm font-bold tracking-widest text-[#264653]/60 uppercase">{formatDateRange(edu.startDate, edu.endDate, edu.startDatePrecision, edu.endDatePrecision)}</p>
                          {edu.gpa ? <p className="mt-2 text-sm font-bold tracking-widest text-[#264653]/60 uppercase">{edu.gpa}</p> : null}
                        </div>
                      ))}
                    </CollapsibleList>
                  </section>
                ),
    skills: skills.length > 0 && (
                  <section key="skills" className="scroll-mt-32">
                    <h2 className="mb-10 text-4xl font-black text-[#264653] uppercase tracking-tight">{labels.skills}</h2>
                    <div className="space-y-8">
                      {Object.entries(groupedSkills).map(([category, items]) => (
                        <div key={category} className="bg-white border-4 border-[#264653] p-6 rounded-xl shadow-[6px_6px_0_0_color-mix(in srgb, var(--lf-accent) 50%, white)]">
                          <h3 className="mb-4 text-sm font-black uppercase tracking-widest text-[var(--lf-accent)]">{category}</h3>
                          <div className="flex flex-wrap gap-2">
                            {items.map((skill) => (
                              <TechChip
                                key={skill}
                                name={skill}
                                className="bg-[#FFFCF2] border-2 border-[#264653] px-3 py-1.5 text-sm font-bold text-[#264653]"
                              />
                            ))}
                          </div>
                        </div>
                      ))}
                    </div>
                  </section>
                ),
    certifications: certifications.length > 0 && (
                    <section key="certifications">
                      <h2 className="mb-10 text-4xl font-black text-[#264653] uppercase tracking-tight">{labels.certifications}</h2>
                      <CollapsibleList initial={3} wrapperClassName="space-y-6" buttonClassName="mt-8 bg-[#264653] text-white px-8 py-3 font-bold uppercase tracking-widest hover:bg-[var(--lf-accent)] transition-colors">
                        {certifications.map((cert) => (
                          <div key={cert.id} className="bg-[color-mix(in_srgb,var(--lf-accent)_50%,white)]/20 border-l-8 border-[var(--lf-accent)] p-6">
                            <h3 className="text-lg font-black text-[#264653] uppercase">
                              {cert.url ? (
                                <a href={cert.url} target="_blank" rel="noreferrer" className="hover:text-[var(--lf-accent)] transition-colors">{cert.name}</a>
                              ) : cert.name}
                            </h3>
                            <p className="text-base font-bold text-[#264653]/70 mt-1">{cert.issuer}</p>
                          </div>
                        ))}
                      </CollapsibleList>
                    </section>
                  ),
    achievements: achievements.length > 0 && (
                    <section key="achievements">
                      <h2 className="mb-10 text-4xl font-black text-[#264653] uppercase tracking-tight">{labels.achievements}</h2>
                      <CollapsibleList initial={3} wrapperClassName="space-y-6" buttonClassName="mt-8 bg-[#264653] text-white px-8 py-3 font-bold uppercase tracking-widest hover:bg-[var(--lf-accent)] transition-colors">
                        {achievements.map((ach) => (
                          <div key={ach.id} className="flex gap-4 bg-[color-mix(in_srgb,var(--lf-accent)_20%,transparent)] border-l-8 border-[color-mix(in_srgb,var(--lf-accent)_50%,white)] p-6">
                            <Trophy className="h-8 w-8 text-[var(--lf-accent)] shrink-0" />
                            <div>
                              <h3 className="text-lg font-black text-[#264653] uppercase"><RichText text={ach.title} /></h3>
                              {ach.date && (
                                <p className="text-sm font-bold tracking-widest text-[#264653]/60 uppercase mt-2">
                                  {formatDate(ach.date, ach.datePrecision)}
                                </p>
                              )}
                            </div>
                          </div>
                        ))}
                      </CollapsibleList>
                    </section>
                  ),
    articles: articles.length > 0 && (
                <section key="articles" id="articles" className="scroll-mt-32 max-w-6xl">
                  <h2 className="mb-12 text-4xl font-black text-[#264653] uppercase tracking-tight">{labels.articles}</h2>
                  <CollapsibleList initial={3} wrapperClassName="grid gap-8 md:grid-cols-2" buttonClassName="mt-12 mx-auto bg-[#264653] text-white px-8 py-3 font-bold uppercase tracking-widest hover:bg-[var(--lf-accent)] transition-colors">
                    {articles.map((article) => (
                      <a key={article.id} href={article.url} data-lf-track="article" data-lf-label={stripRichTextToPlain(article.title)} data-lf-id={article.id} target="_blank" rel="noreferrer" className="block bg-white border-4 border-[#264653] p-8 rounded-xl shadow-[8px_8px_0_0_#264653] hover:-translate-y-2 hover:shadow-[12px_12px_0_0_var(--lf-accent)] transition-all">
                        <ArticleSourceLabel source={article.source} className="mb-2" />
                        <h3 className="text-2xl font-black text-[#264653] uppercase mb-4"><RichText text={article.title} /></h3>
                        {article.description && <p className="text-lg font-medium text-[#264653]/80 mb-6"><RichText text={article.description} /></p>}
                        <div className="flex items-center gap-4 text-sm font-bold tracking-widest uppercase text-[var(--lf-accent)]">
                          {article.publishedAt && <span>{new Date(article.publishedAt).toLocaleDateString("en-US", { month: "short", year: "numeric" })}</span>}
                          {article.readTime && <span>{article.readTime} min read</span>}
                        </div>
                      </a>
                    ))}
                  </CollapsibleList>
                </section>
              ),
    profiles: hasProfiles && (
                <section key="profiles" id="profiles" className="scroll-mt-32 max-w-4xl">
                  <h2 className="mb-10 text-4xl font-black text-[#264653] uppercase tracking-tight">{labels.profiles}</h2>
                  <div className="bg-white border-4 border-[#264653] p-8 rounded-xl shadow-[8px_8px_0_0_var(--lf-accent)]">
                    <ProfileLinksSection
                      portfolio={portfolio}
                      profiles={socialProfiles}
                      chipClassName="text-sm font-bold text-[#264653] bg-[color-mix(in_srgb,var(--lf-accent)_50%,white)]/30 px-3 py-1.5 rounded"
                      pillClassName="bg-[#264653] hover:bg-[var(--lf-accent)] text-white rounded px-3 py-1.5 transition-colors"
                      titleClassName="text-sm font-black uppercase tracking-widest text-[var(--lf-accent)]"
                      textClassName="text-lg font-medium text-[#264653]/80"
                    />
                  </div>
                </section>
              ),
    github: contributionCalendar && (
                <section key="github" className="scroll-mt-32 min-w-0">
                  <h2 className="mb-12 text-4xl font-black text-[#264653] uppercase tracking-tight">{labels.github}</h2>
                  <div className="min-w-0">
                    <GitHubContributionHeatmap
                      calendar={contributionCalendar}
                      profileUrl={githubProfile?.url}
                      username={githubProfile?.username}
                      variant="creative"
                      stretch
                      className="mt-0 border-0 pt-0"
                      frameClassName="rounded-none border-0 bg-transparent p-0 shadow-none"
                      label={null}
                    />
                  </div>
                </section>
              ),
  };

  return (
    <div className={cn(TEMPLATE_CONTAINER, "min-h-screen bg-[#FFFCF2] text-[#264653] font-sans font-medium overflow-x-hidden")} style={accentRootStyle(primaryColor)}>
      <div className="mx-auto max-w-6xl px-4 py-12 sm:px-8 md:py-20">

        {navbarEnabled && (
          <nav className="mb-16">
            <TemplateNavbar
              items={sections}
              className="justify-start gap-4 md:gap-8 border-none bg-transparent"
              linkClassName="text-sm font-bold uppercase tracking-widest text-[#264653] hover:text-[var(--lf-accent)] transition-colors relative after:absolute after:bottom-[-4px] after:left-0 after:w-full after:h-1 after:bg-[var(--lf-accent)] after:scale-x-0 hover:after:scale-x-100 after:transition-transform after:origin-left"
            />
          </nav>
        )}

        <header className="mb-24 relative">
          <div className="absolute top-0 right-0 -mr-20 -mt-20 w-64 h-64 bg-[color-mix(in_srgb,var(--lf-accent)_50%,white)] rounded-full mix-blend-multiply blur-2xl opacity-60 pointer-events-none" />
          <div className="absolute top-20 right-40 w-48 h-48 bg-[var(--lf-accent)] rounded-full mix-blend-multiply blur-2xl opacity-60 pointer-events-none" />

          <div className="relative z-10 flex flex-col md:flex-row gap-12 items-start">
            <div className="flex-1">
              <motion.h1
                initial={{ opacity: 0, y: 20 }}
                animate={{ opacity: 1, y: 0 }}
                className="min-w-0 text-balance [overflow-wrap:anywhere] text-2xl @sm:text-4xl @md:text-6xl @lg:text-8xl font-black tracking-tighter text-[#264653] uppercase leading-none"
              >
                <RichText text={portfolio.title} />
              </motion.h1>
              {portfolio.headline && (
                <motion.p
                  initial={{ opacity: 0, y: 20 }}
                  animate={{ opacity: 1, y: 0 }}
                  transition={{ delay: 0.1 }}
                  className="mt-6 text-2xl md:text-3xl text-[var(--lf-accent)] font-bold tracking-tight"
                >
                  <RichText text={portfolio.headline} />
                </motion.p>
              )}

              <div className="mt-8 flex flex-col gap-4">
                <ContactChips portfolio={portfolio} chipClassName="rounded-md border border-[#264653]/25 bg-[color-mix(in_srgb,var(--lf-accent)_50%,white)]/30 px-3 py-1.5 text-sm font-bold text-[#264653]" />
                <HeroProfileButtons
                  profiles={socialProfiles}
                  className="bg-[#264653] hover:bg-[var(--lf-accent)] text-white rounded p-2 transition-colors"
                />
                {hasNonHeroSocialProfiles(socialProfiles) && (
                  <SocialPills
                    profiles={socialProfiles}
                    showUsername
                    excludeHeroPlatforms
                    className="bg-[#264653] hover:bg-[var(--lf-accent)] text-white rounded p-2 transition-colors"
                  />
                )}
              </div>
            </div>

          </div>
        </header>

        <main className="space-y-32">
          {renderSections(resolved, "full", { ...blocks, linkedin: linkedinSection })}

          {customSections.map((cs) => (
                <section key={cs.id}>
                  <h2 className="mb-12 text-4xl font-black text-[#264653] uppercase tracking-tight">{cs.label}</h2>
                  <CustomSectionItems
                    items={cs.items}
                    titleClassName="text-2xl font-black text-[#264653] uppercase"
                    textClassName="text-lg font-medium text-[#264653]/80 mt-2"
                    chipClassName="inline-block mt-4 mr-4 bg-[#FFFCF2] border-2 border-[#264653] px-3 py-1.5 text-xs font-bold text-[#264653] uppercase tracking-wider"
                    buttonClassName="mt-12 bg-[#264653] text-white px-8 py-3 font-bold uppercase tracking-widest hover:bg-[var(--lf-accent)] transition-colors inline-block"
                  />
                </section>
              ))}

        </main>
      </div>
    </div>
  );
}