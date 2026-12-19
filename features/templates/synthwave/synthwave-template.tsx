import { resolveAccentColor, accentRootStyle } from "@/features/templates/template-accent-palettes";
import { stripRichTextToPlain } from "@/lib/rich-text";
import type { PortfolioData } from "../types";
import { cn } from "@/lib/utils";
import {
  GitHubContributionHeatmap,
  parseContributionCalendar,
} from "../github-contribution-heatmap";
import { Sun, Music, Zap } from "lucide-react";
import { ArticleSourceLabel, RichText,
  buildTemplateSections,
  ContactChips,
  CustomSectionItems,
  DescriptionBlock,
  TechChip,
  HeroProfileButtons,
  ProfileLinksSection,
  ProjectActions,
  PROJECT_CARD,
  PROJECT_CARD_BODY,
  PROJECT_CARD_HEADER,
  PROJECT_CARD_META,
  PROJECT_CARD_TITLE,
  PROJECTS_GRID_2,
  SocialPills,
  hasNonHeroSocialProfiles,
  SPLIT_CARD_ROW,
  TEMPLATE_CONTAINER,
  TemplateNavbar,
  getSectionLabels,
} from "../shared";
import { CollapsibleList } from "../collapsible-list";
import { formatDate, formatDateRange, groupSkillsByCategory, sortExperiencesNewestFirst } from "../utils";
import { TemplateProjectPreview } from "@/components/template-project-preview";
import { getTemplateSectionLayout } from "../section-layouts";
import {
  renderSections,
  resolveSectionLayout,
  type ReorderableSectionKey,
} from "../section-order";
import { LinkedInSection } from "@/features/templates/components/linkedin-section";


export function SynthwaveTemplate({ data }: { data: PortfolioData }) {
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
  const primaryColor = resolveAccentColor("synthwave", portfolio.customization);
  const labels = getSectionLabels(portfolio.customization);
  const groupedSkills = groupSkillsByCategory(skills);
  const githubProfile = socialProfiles.find(
    (profile) => profile.platform.toLowerCase() === "github"
  );
  const githubStats = githubProfile?.cachedStats as Record<string, unknown> | null;
  const contributionCalendar = parseContributionCalendar(
    githubStats?.contributionCalendar
  );
  const featuredProjects = projects.filter((project) => project.featured);
  const visibleProjects =
    featuredProjects.length > 0
      ? [...featuredProjects, ...projects.filter((p) => !p.featured)]
      : projects;
  const { hasProfiles, navbarEnabled, sections } = buildTemplateSections(data);
  const resolved = resolveSectionLayout(
    getTemplateSectionLayout("synthwave"),
    portfolio.customization,
  );


  const linkedinSection = data.linkedin ? (
    <LinkedInSection
      data={data.linkedin}
      heading={<h2 className="text-3xl font-black text-white uppercase tracking-widest drop-shadow-[0_0_8px_rgba(255,255,255,0.5)]">{labels.linkedin}</h2>}
      classes={{
            aboutList: "space-y-3 pl-6 text-lg md:text-xl leading-relaxed text-[#e0e0e0] font-medium marker:text-[var(--lf-accent)]",
            aboutParagraph: "text-lg md:text-xl leading-relaxed text-[#e0e0e0] font-medium",
            postList: "list-disc space-y-2 pl-5 text-sm font-black text-white uppercase tracking-wider leading-snug",
            postParagraph: "text-sm font-black text-white uppercase tracking-wider leading-snug",
            descriptionParagraph: "text-[#b0b0b0] leading-relaxed font-medium",
            descriptionList: "space-y-2 pl-5 text-[#b0b0b0] leading-relaxed font-medium marker:text-[var(--lf-accent)]",
          card: "bg-[#1a0b2e]/90 border-2 border-[var(--lf-accent)] p-6 shadow-[0_0_20px_rgba(255,0,127,0.25)]",
          title: "text-xl font-black text-white uppercase tracking-wider drop-shadow-[0_0_5px_rgba(255,255,255,0.5)]",
          text: "text-sm leading-relaxed text-pink-100/80",
          muted: "text-[var(--lf-accent)] text-[10px] font-bold uppercase tracking-widest",
          chip: "bg-[#0d0221] border border-[color-mix(in_srgb,var(--lf-accent)_50%,transparent)] text-[var(--lf-accent)] text-xs font-bold px-3 py-1.5 uppercase tracking-widest",
          link: "text-xs font-black uppercase tracking-widest text-[#ffbc00] hover:underline",
          section: "scroll-mt-32",
      }}
    />
  ) : null;

  const blocks: Partial<Record<ReorderableSectionKey, React.ReactNode>> = {
    about: portfolio.summary ? (
      <section key="about" id="about" className="scroll-mt-32">

            <div className="bg-[#1a0b2e]/80 backdrop-blur-md border-l-4 border-[var(--lf-accent)] p-8 md:p-12 shadow-[0_0_20px_rgba(255,0,127,0.2)]">
              <SectionHeading icon={<Sun className="w-6 h-6 text-[#ffbc00]" />}>{labels.about}</SectionHeading>
              <DescriptionBlock
                text={portfolio.summary}
                paragraphClassName="text-lg md:text-xl leading-relaxed text-[#e0e0e0] font-medium"
                listClassName="space-y-3 pl-6 text-lg md:text-xl leading-relaxed text-[#e0e0e0] font-medium marker:text-[var(--lf-accent)]"
              />
            </div>
      </section>
    ) : null,

    projects: visibleProjects.length > 0 ? (
      <section key="projects" id="work" className="scroll-mt-32">

            <SectionHeading icon={<Zap className="w-6 h-6 text-[var(--lf-accent)]" />}>{labels.projects}</SectionHeading>
            <CollapsibleList
              initial={4}
              wrapperClassName={cn(PROJECTS_GRID_2, "gap-8")}
              buttonClassName="col-span-full mt-10 mx-auto block bg-[#26004c] border border-[var(--lf-accent)] px-8 py-4 text-sm font-bold text-[var(--lf-accent)] shadow-[0_0_15px_rgba(0,240,255,0.3)] hover:bg-[var(--lf-accent)] hover:text-[#0d0221] transition-all uppercase tracking-widest"
            >
              {visibleProjects.map((project) => (
                <article key={project.id} className={cn(PROJECT_CARD, "group flex flex-col border border-[color-mix(in_srgb,var(--lf-accent)_50%,transparent)] bg-[#1a0b2e]/90 p-1 shadow-[0_0_15px_rgba(255,0,127,0.1)] transition-all duration-300 hover:border-[var(--lf-accent)] hover:shadow-[0_0_25px_rgba(255,0,127,0.4)]")}>
                  <div className="relative border-b-2 border-[var(--lf-accent)]">
                    <TemplateProjectPreview templateId="synthwave"
                      liveUrl={project.liveUrl ?? null}
                      imageUrl={project.imageUrl ?? null}
                      projectId={project.id}
                      livePreviewProjectIds={livePreviewProjectIds}
                      alt={stripRichTextToPlain(project.title)}
                      loading="lazy"
                      containerClassName="overflow-hidden bg-[#0d0221]"
                      className="h-full w-full object-cover object-top filter contrast-125 saturate-150 transition-transform duration-700 group-hover:scale-110"
                     accentColor={primaryColor} />
                    <div className="pointer-events-none absolute inset-0 bg-linear-to-t from-[color-mix(in_srgb,var(--lf-accent)_40%,transparent)] to-transparent mix-blend-overlay" />
                  </div>

                  <div className={cn(PROJECT_CARD_BODY, "flex h-full flex-col bg-[#0d0221] p-5")}>
                    <div className="flex flex-col grow">
                      <div className={cn(PROJECT_CARD_HEADER, "mb-3")}>
                        <div className={PROJECT_CARD_META}>
                          <h3 className={cn(PROJECT_CARD_TITLE, "text-2xl font-black text-white uppercase tracking-wider group-hover:text-[var(--lf-accent)] transition-colors drop-shadow-[0_0_5px_rgba(0,240,255,0.5)]")}>
                            <RichText text={project.title} />
                          </h3>
                          {project.featured && (
                            <span className="bg-[#ffbc00] text-[#0d0221] text-xs font-bold px-2 py-1 shrink-0 uppercase tracking-widest">
                              High Score
                            </span>
                          )}
                        </div>
                      </div>

                      {project.description && (
                        <DescriptionBlock
                          text={project.description}
                          paragraphClassName="text-[#b0b0b0] leading-relaxed mb-6 grow font-medium"
                          listClassName="mb-6 grow space-y-2 pl-5 text-[#b0b0b0] leading-relaxed font-medium marker:text-[var(--lf-accent)]"
                        />
                      )}

                      <div className="flex flex-wrap gap-2 mb-6">
                        {project.techStack.map((tech) => (
                          <TechChip
                            key={tech}
                            name={tech}
                            className="border border-[var(--lf-accent)] text-[var(--lf-accent)] text-[10px] font-bold px-2 py-1 uppercase tracking-widest bg-[color-mix(in_srgb,var(--lf-accent)_10%,transparent)]"
                          />
                        ))}
                      </div>

                      <div className="mt-auto pt-4 border-t border-[color-mix(in_srgb,var(--lf-accent)_30%,transparent)]">
                        <ProjectActions
                          liveUrl={project.liveUrl}
                          sourceUrl={project.sourceUrl}
                          label={stripRichTextToPlain(project.title)}
                          projectId={project.id}
                          liveClassName="bg-[var(--lf-accent)] text-[#0d0221] text-xs font-bold px-5 py-2 hover:bg-white transition-colors mr-3 uppercase tracking-widest shadow-[0_0_10px_rgba(0,240,255,0.5)]"
                          sourceClassName="border border-[var(--lf-accent)] text-[var(--lf-accent)] text-xs font-bold px-5 py-2 hover:bg-[var(--lf-accent)] hover:text-[#0d0221] transition-colors uppercase tracking-widest"
                        />
                      </div>
                    </div>
                  </div>
                </article>
              ))}
            </CollapsibleList>
      </section>
    ) : null,

    experience: experiences.length > 0 ? (
      <section key="experience" id="experience" className="scroll-mt-32">

              <SectionHeading icon={<Music className="w-5 h-5 text-[var(--lf-accent)]" />}>{labels.experience}</SectionHeading>
              <CollapsibleList
                initial={4}
                wrapperClassName="space-y-6"
                buttonClassName="mt-6 bg-transparent border border-[#ffbc00] px-6 py-3 text-sm font-bold text-[#ffbc00] shadow-[0_0_10px_rgba(255,188,0,0.3)] hover:bg-[#ffbc00] hover:text-[#0d0221] transition-all uppercase tracking-widest"
              >
                {experiences.map((exp) => (
                  <article key={exp.id} className="bg-[#1a0b2e]/80 border-l-4 border-[var(--lf-accent)] p-6 shadow-[0_0_15px_rgba(0,240,255,0.1)]">
                    <h3 className="text-xl font-black text-white uppercase tracking-wider mb-1 drop-shadow-[0_0_5px_rgba(255,255,255,0.5)]"><RichText text={exp.role} /></h3>
                    <p className="text-[var(--lf-accent)] font-bold text-lg mb-3 uppercase tracking-widest"><RichText text={exp.company} /></p>
                    {(exp.startDate || exp.endDate) && (
                      <div className="inline-block bg-[#0d0221] border border-[color-mix(in_srgb,var(--lf-accent)_50%,transparent)] text-[var(--lf-accent)] text-[10px] font-bold px-3 py-1 mb-4 uppercase tracking-widest">
                        {formatDateRange(exp.startDate, exp.endDate, exp.startDatePrecision, exp.endDatePrecision)}
                      </div>
                    )}
                    {exp.description && (
                      <div className="text-[#d0d0d0] text-sm leading-relaxed font-medium">
                        <DescriptionBlock
                          text={exp.description}
                          paragraphClassName="mb-2"
                          listClassName="list-disc pl-5 space-y-1 marker:text-[#ffbc00]"
                        />
                      </div>
                    )}
                  </article>
                ))}
              </CollapsibleList>
      </section>
    ) : null,

    skills: skills.length > 0 ? (
      <section key="skills">

                <SectionHeading>{labels.skills}</SectionHeading>
                <div className="bg-[#1a0b2e]/80 border border-[color-mix(in_srgb,var(--lf-accent)_50%,transparent)] p-8 shadow-[0_0_15px_rgba(255,0,127,0.1)]">
                  <div className="space-y-8">
                    {Object.entries(groupedSkills).map(([category, names]) => (
                      <div key={category}>
                        <h3 className="text-sm font-black text-[#ffbc00] uppercase tracking-widest mb-4 drop-shadow-[0_0_5px_rgba(255,188,0,0.5)]">
                          {category}
                        </h3>
                        <div className="flex flex-wrap gap-2">
                          {names.map((name) => (
                            <TechChip
                              key={name}
                              name={name}
                              className="bg-[#0d0221] border border-[color-mix(in_srgb,var(--lf-accent)_50%,transparent)] text-[var(--lf-accent)] text-xs font-bold px-3 py-1.5 uppercase tracking-widest hover:border-[var(--lf-accent)] hover:shadow-[0_0_10px_rgba(0,240,255,0.5)] transition-all cursor-default"
                            />
                          ))}
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
      </section>
    ) : null,

    education: educations.length > 0 ? (
      <section key="education">

                <SectionHeading>{labels.education}</SectionHeading>
                <CollapsibleList
                  initial={3}
                  wrapperClassName="space-y-4"
                  buttonClassName="mt-6 bg-transparent border border-[var(--lf-accent)] px-6 py-3 text-sm font-bold text-[var(--lf-accent)] shadow-[0_0_10px_rgba(0,240,255,0.3)] hover:bg-[var(--lf-accent)] hover:text-[#0d0221] transition-all uppercase tracking-widest"
                >
                  {educations.map((edu) => (
                    <article key={edu.id} className="bg-[#1a0b2e]/80 border border-[color-mix(in_srgb,var(--lf-accent)_30%,transparent)] p-6 hover:border-[var(--lf-accent)] transition-colors">
                      <h3 className="text-lg font-black text-white uppercase tracking-wider"><RichText text={edu.degree} /></h3>
                      <p className="text-[var(--lf-accent)] text-sm font-bold mt-1 uppercase tracking-widest"><RichText text={edu.institution} /></p>
                      <div className="flex justify-between items-center mt-4 text-[10px] font-bold text-[#b0b0b0] uppercase tracking-widest">
                        {(edu.startDate || edu.endDate) && (
                          <span className="bg-[#0d0221] px-2 py-1 border border-[#b0b0b0]/30">{formatDateRange(edu.startDate, edu.endDate, edu.startDatePrecision, edu.endDatePrecision)}</span>
                        )}
                        {edu.gpa && <span className="text-[#ffbc00]">{edu.gpa}</span>}
                      </div>
                    </article>
                  ))}
                </CollapsibleList>
      </section>
    ) : null,

    certifications: certifications.length > 0 ? (
      <section key="certifications">

                <SectionHeading>{labels.certifications}</SectionHeading>
                <CollapsibleList
                  initial={4}
                  wrapperClassName="space-y-4"
                  buttonClassName="mt-6 bg-transparent border border-[var(--lf-accent)] px-6 py-3 text-sm font-bold text-[var(--lf-accent)] shadow-[0_0_10px_rgba(255,0,127,0.3)] hover:bg-[var(--lf-accent)] hover:text-white transition-all uppercase tracking-widest"
                >
                  {certifications.map((cert) => (
                    <article key={cert.id} className={cn(SPLIT_CARD_ROW, "bg-[#1a0b2e]/80 border-l-2 border-[#ffbc00] p-5")}>
                      <div className="min-w-0">
                        <h3 className="text-sm font-black text-white uppercase tracking-wider">
                          {cert.url ? (
                            <a href={cert.url} target="_blank" rel="noopener noreferrer" className="hover:text-[var(--lf-accent)] transition-colors drop-shadow-[0_0_5px_rgba(255,255,255,0.5)]">
                              {cert.name}
                            </a>
                          ) : (
                            cert.name
                          )}
                        </h3>
                        <p className="text-xs font-bold text-[var(--lf-accent)] mt-1 uppercase tracking-widest">{cert.issuer}</p>
                      </div>
                      {cert.issueDate && (
                        <span className="bg-[#0d0221] border border-[#ffbc00]/50 text-[#ffbc00] text-[10px] font-bold px-2 py-1 shrink-0">
                          {formatDate(cert.issueDate, cert.issueDatePrecision)}
                        </span>
                      )}
                    </article>
                  ))}
                </CollapsibleList>
      </section>
    ) : null,

    achievements: achievements.length > 0 ? (
      <section key="achievements">

                <SectionHeading>{labels.achievements}</SectionHeading>
                <CollapsibleList
                  initial={4}
                  wrapperClassName="space-y-4"
                  buttonClassName="mt-6 bg-transparent border border-[var(--lf-accent)] px-6 py-3 text-sm font-bold text-[var(--lf-accent)] shadow-[0_0_10px_rgba(0,240,255,0.3)] hover:bg-[var(--lf-accent)] hover:text-[#0d0221] transition-all uppercase tracking-widest"
                >
                  {achievements.map((ach) => (
                    <article key={ach.id} className="bg-[#1a0b2e]/80 border border-[color-mix(in_srgb,var(--lf-accent)_30%,transparent)] p-5 flex items-start gap-4 hover:border-[var(--lf-accent)] transition-colors">
                      <div className="text-[#ffbc00] mt-0.5 drop-shadow-[0_0_5px_rgba(255,188,0,0.8)]">
                        <Zap className="w-5 h-5" />
                      </div>
                      <div>
                        <h3 className="text-sm font-black text-white uppercase tracking-wider leading-snug"><RichText text={ach.title} /></h3>
                        {ach.date && (
                          <p className="text-[10px] font-bold text-[var(--lf-accent)] mt-2 uppercase tracking-widest">
                            {formatDate(ach.date, ach.datePrecision)}
                          </p>
                        )}
                      </div>
                    </article>
                  ))}
                </CollapsibleList>
      </section>
    ) : null,

    articles: articles.length > 0 ? (
      <section key="articles" id="writing" className="scroll-mt-32">

            <SectionHeading>{labels.articles}</SectionHeading>
            <CollapsibleList
              initial={4}
              wrapperClassName="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-6"
              buttonClassName="col-span-full mt-10 mx-auto block bg-transparent border border-[#ffbc00] px-8 py-4 text-sm font-bold text-[#ffbc00] shadow-[0_0_15px_rgba(255,188,0,0.3)] hover:bg-[#ffbc00] hover:text-[#0d0221] transition-all uppercase tracking-widest"
            >
              {articles.map((article) => (
                <article key={article.id} className="bg-[#1a0b2e]/80 border-t-4 border-[var(--lf-accent)] p-6 shadow-[0_0_15px_rgba(0,240,255,0.1)] hover:shadow-[0_0_20px_rgba(0,240,255,0.3)] transition-all flex flex-col group">
                  <ArticleSourceLabel source={article.source} className="mb-2" />
                  <h3 className="text-lg font-black text-white uppercase tracking-wider mb-4 group-hover:text-[var(--lf-accent)] transition-colors leading-tight drop-shadow-[0_0_5px_rgba(255,255,255,0.3)]">
                    <a href={article.url} data-lf-track="article" data-lf-label={stripRichTextToPlain(article.title)} data-lf-id={article.id} target="_blank" rel="noopener noreferrer">
                      <RichText text={article.title} />
                    </a>
                  </h3>
                  {article.description && (
                    <p className="text-[#b0b0b0] text-sm leading-relaxed mb-6 grow font-medium">
                      <RichText text={article.description} />
                    </p>
                  )}
                  <div className="mt-auto flex flex-wrap items-center gap-3 text-[10px] font-bold text-[#ffbc00] pt-4 border-t border-[#ffbc00]/20 uppercase tracking-widest">
                    {article.publishedAt && (
                      <span>{new Date(article.publishedAt).toLocaleDateString()}</span>
                    )}
                    {article.readTime != null && <span>{article.readTime} MIN</span>}
                  </div>
                </article>
              ))}
            </CollapsibleList>
      </section>
    ) : null,

    profiles: hasProfiles ? (
      <section key="profiles" id="profiles" className="scroll-mt-32">

            <div className="bg-[#1a0b2e]/90 border-2 border-[var(--lf-accent)] p-10 md:p-14 text-center shadow-[0_0_30px_rgba(255,0,127,0.3)] relative overflow-hidden">
              <div className="absolute top-0 right-0 w-full h-1 bg-linear-to-r from-transparent via-[var(--lf-accent)] to-transparent" />
              <div className="absolute bottom-0 left-0 w-full h-1 bg-linear-to-r from-transparent via-[#ffbc00] to-transparent" />
              <h2 className="text-3xl font-black text-white uppercase tracking-widest mb-8 drop-shadow-[0_0_8px_rgba(255,255,255,0.5)]">{labels.profiles}</h2>
              <div className="flex justify-center">
                <ProfileLinksSection
                  portfolio={portfolio}
                  profiles={socialProfiles}
                  chipClassName="bg-[#0d0221] hover:bg-[var(--lf-accent)] border border-[var(--lf-accent)] px-6 py-3 text-sm font-bold text-[var(--lf-accent)] hover:text-white transition-all shadow-[0_0_10px_rgba(255,0,127,0.3)] uppercase tracking-widest"
                  pillClassName="bg-[#0d0221] hover:bg-[var(--lf-accent)] border border-[var(--lf-accent)] px-6 py-3 text-sm font-bold text-[var(--lf-accent)] hover:text-[#0d0221] transition-all shadow-[0_0_10px_rgba(0,240,255,0.3)] uppercase tracking-widest"
                  titleClassName="text-white font-black uppercase tracking-wider"
                  textClassName="text-[#b0b0b0]"
                />
              </div>
            </div>
      </section>
    ) : null,

    github: contributionCalendar ? (
      <section key="github" className="scroll-mt-32 min-w-0">
            <SectionHeading>{labels.github}</SectionHeading>
            <div className="min-w-0 overflow-x-auto bg-[#1a0b2e]/80 border border-[color-mix(in_srgb,var(--lf-accent)_50%,transparent)] p-5 md:p-8 shadow-[0_0_15px_rgba(0,240,255,0.1)]">
              <GitHubContributionHeatmap
                calendar={contributionCalendar}
                profileUrl={githubProfile?.url}
                username={githubProfile?.username}
                variant="modern"
                stretch
                className="mt-0 border-0 pt-0"
                frameClassName="rounded-none border-0 bg-transparent p-0 shadow-none"
                label={null}
              />
            </div>
      </section>
    ) : null,
  };

  return (
    <div className={cn(TEMPLATE_CONTAINER, "min-h-screen bg-[#0d0221] text-[var(--lf-accent)] font-sans selection:bg-[var(--lf-accent)] selection:text-white overflow-hidden relative pb-20")} style={accentRootStyle(primaryColor)}>
      {/* Synthwave Sun & Grid Background */}
      <div className="absolute inset-0 z-0 pointer-events-none overflow-hidden">
        <div className="absolute top-[10%] left-1/2 -translate-x-1/2 w-[60vw] max-w-[600px] aspect-square rounded-full bg-linear-to-b from-[var(--lf-accent)] via-[#ff7700] to-transparent opacity-80 blur-[2px]"
          style={{ clipPath: 'polygon(0 0, 100% 0, 100% 50%, 0 50%, 0 55%, 100% 55%, 100% 60%, 0 60%, 0 65%, 100% 65%, 100% 72%, 0 72%, 0 80%, 100% 80%, 100% 100%, 0 100%)' }} />

        <div className="absolute bottom-0 left-0 right-0 h-[50vh] bg-linear-to-t from-[#26004c] to-transparent" />

        <div className="absolute bottom-0 left-[-50%] right-[-50%] h-[50vh]"
          style={{
            backgroundImage: `linear-gradient(var(--lf-accent) 2px, transparent 2px), linear-gradient(90deg, var(--lf-accent) 2px, transparent 2px)`,
            backgroundSize: '40px 40px',
            transform: 'perspective(500px) rotateX(60deg) translateY(100px) translateZ(200px)',
            opacity: 0.5
          }}
        />
      </div>

      <div className="mx-auto max-w-6xl px-4 py-12 relative z-10 space-y-20">

        {navbarEnabled && (
          <div className="sticky top-6 z-50 mb-16 flex min-w-0 w-full justify-center px-2">
            <TemplateNavbar
              items={sections}
              className="w-full max-w-full @md:w-auto rounded-full border border-[var(--lf-accent)] bg-[#0d0221]/80 p-2 shadow-[0_0_15px_rgba(255,0,127,0.5)] backdrop-blur-md"
              linkClassName="px-4 py-2 text-xs @md:px-5 @md:text-sm font-bold text-[var(--lf-accent)] hover:bg-[var(--lf-accent)] hover:text-white transition-all rounded-full uppercase tracking-widest"
            />
          </div>
        )}

        <header className="flex flex-col items-center text-center max-w-4xl mx-auto pt-10">
          <h1 className="min-w-0 text-balance [overflow-wrap:anywhere] text-2xl @sm:text-4xl @md:text-6xl @lg:text-8xl font-black text-transparent bg-clip-text bg-linear-to-b from-[var(--lf-accent)] to-[var(--lf-accent)] mb-4 tracking-tighter drop-shadow-[0_0_10px_rgba(0,240,255,0.5)]" style={{ WebkitTextStroke: '1px #ffffff' }}>
            <RichText text={portfolio.title} />
          </h1>

          {portfolio.headline && (
            <p className="text-base @md:text-xl @lg:text-3xl text-[#ffbc00] font-bold mb-10 tracking-widest uppercase drop-shadow-[0_0_8px_rgba(255,188,0,0.8)]">
              <RichText text={portfolio.headline} />
            </p>
          )}

          <div className="flex flex-wrap justify-center gap-4 mb-8">
            <ContactChips
              portfolio={portfolio}
              chipClassName="bg-[#26004c]/80 border border-[var(--lf-accent)] hover:bg-[var(--lf-accent)] hover:text-[#0d0221] px-6 py-3 rounded-none text-sm font-bold text-[var(--lf-accent)] transition-all shadow-[0_0_10px_rgba(0,240,255,0.3)] uppercase tracking-widest"
            />
            <HeroProfileButtons
              profiles={socialProfiles}
              className="bg-[var(--lf-accent)] text-white px-8 py-3 rounded-none text-sm font-bold transition-all shadow-[0_0_15px_rgba(255,0,127,0.6)] hover:bg-white hover:text-[var(--lf-accent)] uppercase tracking-widest border border-[var(--lf-accent)]"
            />
          </div>

          {hasNonHeroSocialProfiles(socialProfiles) && (
            <div className="mt-4">
              <SocialPills
                profiles={socialProfiles}
                showUsername
                excludeHeroPlatforms
                className="text-sm font-bold text-[#ffbc00] hover:text-white transition-colors px-4 py-2 bg-[#26004c]/50 border border-[#ffbc00]/30 rounded-full"
              />
            </div>
          )}
        </header>

        {renderSections(resolved, "full", { ...blocks, linkedin: linkedinSection })}

        {customSections.length > 0 && customSections.map((cs) => (
          <section key={cs.id} className="scroll-mt-32">
            <SectionHeading>{cs.label}</SectionHeading>
            <div className="bg-[#1a0b2e]/80 border border-[color-mix(in_srgb,var(--lf-accent)_50%,transparent)] p-8 shadow-[0_0_15px_rgba(255,0,127,0.1)]">
              <CustomSectionItems
                items={cs.items}
                titleClassName="text-lg font-black text-white uppercase tracking-wider mb-1 drop-shadow-[0_0_5px_rgba(255,255,255,0.3)]"
                textClassName="text-[#d0d0d0] text-sm font-medium leading-relaxed"
                chipClassName="bg-[#0d0221] border border-[color-mix(in_srgb,var(--lf-accent)_50%,transparent)] text-[var(--lf-accent)] text-[10px] font-bold px-2 py-1 uppercase tracking-widest"
              />
            </div>
          </section>
        ))}

      </div>
    </div>
  );
}

function SectionHeading({ children, icon }: { children: React.ReactNode, icon?: React.ReactNode }) {
  return (
    <h2 className="text-2xl md:text-3xl font-black text-transparent bg-clip-text bg-linear-to-r from-[var(--lf-accent)] to-[var(--lf-accent)] mb-8 flex items-center gap-4 uppercase tracking-widest drop-shadow-[0_0_5px_rgba(0,240,255,0.3)]">
      {icon && <span className="drop-shadow-[0_0_8px_rgba(255,0,127,0.8)]">{icon}</span>}
      {children}
      <span className="ml-4 h-0.5 grow bg-linear-to-r from-[var(--lf-accent)] to-transparent opacity-50" />
    </h2>
  );
}
