import { resolveAccentColor, accentRootStyle } from "@/features/templates/template-accent-palettes";
import { stripRichTextToPlain } from "@/lib/rich-text";
import type { PortfolioData } from "../types";
import { cn } from "@/lib/utils";
import {
  GitHubContributionHeatmap,
  parseContributionCalendar,
} from "../github-contribution-heatmap";
import { Diamond, Star, Award } from "lucide-react";
import { ArticleSourceLabel, RichText,
  buildTemplateSections,
  ContactChips,
  getSectionLabels,
  CustomSectionItems,
  DescriptionBlock,
  TechChip,
  TechIcon,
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
  TEMPLATE_CONTAINER,
  TemplateNavbar,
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


export function GatsbyTemplate({ data }: { data: PortfolioData }) {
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
  const primaryColor = resolveAccentColor("gatsby", portfolio.customization);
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
    getTemplateSectionLayout("gatsby"),
    portfolio.customization,
  );


  const linkedinSection = data.linkedin ? (
    <LinkedInSection
      data={data.linkedin}
      heading={<SectionHeading>{labels.linkedin}</SectionHeading>}
      classes={{
            aboutList: "space-y-4 pl-0 text-lg md:text-xl leading-loose text-[#c0c0c0] font-serif font-light list-none",
            aboutParagraph: "text-lg md:text-xl leading-loose text-[#c0c0c0] font-serif font-light",
            postList: "list-disc space-y-2 pl-5 text-sm font-serif text-[var(--lf-accent)] uppercase tracking-wider leading-snug",
            postParagraph: "text-sm font-serif text-[var(--lf-accent)] uppercase tracking-wider leading-snug",
            descriptionParagraph: "text-[#a0a0a0] leading-relaxed font-light",
            descriptionList: "space-y-2 pl-5 text-[#a0a0a0] leading-relaxed font-light marker:text-[var(--lf-accent)]",
          card: "border border-[var(--lf-accent)]/60 bg-[#0b132b] p-6",
          title: "text-xl font-serif text-[var(--lf-accent)] uppercase tracking-wider",
          text: "text-sm leading-relaxed text-slate-300",
          muted: "text-[#888] text-[10px] font-bold uppercase tracking-[0.2em]",
          chip: "border border-[var(--lf-accent)] px-3 py-1 text-xs uppercase tracking-widest text-[var(--lf-accent)]",
          link: "text-sm uppercase tracking-widest text-[var(--lf-accent)] hover:underline",
          section: "scroll-mt-32",
      }}
    />
  ) : null;

  const blocks: Partial<Record<ReorderableSectionKey, React.ReactNode>> = {
    about: portfolio.summary ? (
      <section key="about" id="about" className="scroll-mt-32">

            <div className="bg-[#111c3d] border border-[color-mix(in_srgb,var(--lf-accent)_30%,transparent)] p-10 md:p-16 relative">
              <div className="absolute top-0 left-1/2 -translate-x-1/2 -translate-y-1/2 bg-[#0b132b] px-4">
                <Diamond className="w-6 h-6 text-[var(--lf-accent)]" />
              </div>
              <SectionHeading className="text-center justify-center mb-10">{labels.about}</SectionHeading>
              <DescriptionBlock
                text={portfolio.summary}
                paragraphClassName="text-lg md:text-xl leading-loose text-[#c0c0c0] font-serif font-light text-center"
                listClassName="space-y-4 pl-0 text-lg md:text-xl leading-loose text-[#c0c0c0] font-serif font-light list-none text-center"
              />
            </div>
      </section>
    ) : null,

    projects: visibleProjects.length > 0 ? (
      <section key="projects" id="work" className="scroll-mt-32">

            <SectionHeading className="mb-12">{labels.projects}</SectionHeading>
            <CollapsibleList
              initial={4}
              wrapperClassName={cn(PROJECTS_GRID_2, "gap-10")}
              buttonClassName="col-span-full mt-12 mx-auto block bg-transparent border border-[var(--lf-accent)] px-10 py-3 text-xs font-bold text-[var(--lf-accent)] hover:bg-[var(--lf-accent)] hover:text-[#0b132b] transition-all uppercase tracking-[0.2em]"
            >
              {visibleProjects.map((project) => (
                <article key={project.id} className={cn(PROJECT_CARD, "group flex flex-col border border-[color-mix(in_srgb,var(--lf-accent)_20%,transparent)] bg-[#111c3d] p-2 transition-all duration-500 hover:border-[var(--lf-accent)]")}>
                  <div className="relative border-b border-[color-mix(in_srgb,var(--lf-accent)_30%,transparent)]">
                    <TemplateProjectPreview templateId="gatsby"
                      liveUrl={project.liveUrl ?? null}
                      imageUrl={project.imageUrl ?? null}
                      projectId={project.id}
                      livePreviewProjectIds={livePreviewProjectIds}
                      alt={stripRichTextToPlain(project.title)}
                      loading="lazy"
                      containerClassName="overflow-hidden bg-[#0b132b]"
                      className="h-full w-full object-cover object-top filter sepia-[0.3] contrast-125 transition-transform duration-1000 group-hover:scale-105"
                     accentColor={primaryColor} />
                  </div>

                  <div className={cn(PROJECT_CARD_BODY, "flex h-full flex-col border border-[color-mix(in_srgb,var(--lf-accent)_10%,transparent)] p-4")}>
                    <div className={cn(PROJECT_CARD_HEADER, "mb-4")}>
                      <div className={PROJECT_CARD_META}>
                        <h3 className={cn(PROJECT_CARD_TITLE, "text-2xl font-serif text-[var(--lf-accent)] uppercase tracking-widest")}>
                          <RichText text={project.title} />
                        </h3>
                        {project.featured && (
                          <span className="border border-[var(--lf-accent)] text-[var(--lf-accent)] text-[10px] font-bold px-2 py-1 uppercase tracking-[0.2em]">
                            Featured
                          </span>
                        )}
                      </div>
                    </div>

                    {project.description && (
                      <DescriptionBlock
                        text={project.description}
                        paragraphClassName="text-[#a0a0a0] leading-relaxed mb-8 grow font-light"
                        listClassName="mb-8 grow space-y-2 pl-5 text-[#a0a0a0] leading-relaxed font-light marker:text-[var(--lf-accent)]"
                      />
                    )}

                    <div className="flex flex-wrap gap-3 mb-8 justify-center">
                      {project.techStack.map((tech) => (
                        <TechChip
                          key={tech}
                          name={tech}
                          className="text-[#888] text-[10px] font-bold uppercase tracking-[0.15em]"
                        />
                      ))}
                    </div>

                    <div className="mt-auto pt-6 border-t border-[color-mix(in_srgb,var(--lf-accent)_20%,transparent)] flex justify-center">
                      <ProjectActions
                        liveUrl={project.liveUrl}
                        sourceUrl={project.sourceUrl}
                        label={stripRichTextToPlain(project.title)}
                        projectId={project.id}
                        liveClassName="bg-[var(--lf-accent)] text-[#0b132b] text-xs font-bold px-6 py-2 hover:bg-white transition-colors mr-4 uppercase tracking-[0.15em]"
                        sourceClassName="border border-[var(--lf-accent)] text-[var(--lf-accent)] text-xs font-bold px-6 py-2 hover:bg-[var(--lf-accent)] hover:text-[#0b132b] transition-colors uppercase tracking-[0.15em]"
                      />
                    </div>
                  </div>
                </article>
              ))}
            </CollapsibleList>
      </section>
    ) : null,

    experience: experiences.length > 0 ? (
      <section key="experience" id="experience" className="scroll-mt-32">

              <SectionHeading className="mb-10">{labels.experience}</SectionHeading>
              <CollapsibleList
                initial={4}
                wrapperClassName="space-y-8"
                buttonClassName="mt-8 bg-transparent border border-[var(--lf-accent)] px-8 py-2 text-xs font-bold text-[var(--lf-accent)] hover:bg-[var(--lf-accent)] hover:text-[#0b132b] transition-all uppercase tracking-[0.2em]"
              >
                {experiences.map((exp) => (
                  <article key={exp.id} className="border-t border-[color-mix(in_srgb,var(--lf-accent)_30%,transparent)] pt-6">
                    <h3 className="text-xl font-serif text-[var(--lf-accent)] uppercase tracking-wider mb-2"><RichText text={exp.role} /></h3>
                    <div className="flex flex-wrap justify-between items-baseline gap-2 mb-4">
                      <p className="text-white font-light tracking-widest uppercase text-sm"><RichText text={exp.company} /></p>
                      {(exp.startDate || exp.endDate) && (
                        <p className="text-[#888] text-[10px] font-bold uppercase tracking-[0.2em]">
                          {formatDateRange(exp.startDate, exp.endDate, exp.startDatePrecision, exp.endDatePrecision)}
                        </p>
                      )}
                    </div>
                    {exp.description && (
                      <div className="text-[#a0a0a0] text-sm leading-relaxed font-light">
                        <DescriptionBlock
                          text={exp.description}
                          paragraphClassName="mb-3"
                          listClassName="space-y-2 pl-5 text-[#a0a0a0] leading-relaxed font-light marker:text-[var(--lf-accent)]"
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

                <SectionHeading className="mb-10">{labels.skills}</SectionHeading>
                <div className="bg-[#111c3d] border border-[color-mix(in_srgb,var(--lf-accent)_20%,transparent)] p-8">
                  <div className="space-y-8">
                    {Object.entries(groupedSkills).map(([category, names]) => (
                      <div key={category}>
                        <h3 className="text-xs font-bold text-[var(--lf-accent)] uppercase tracking-[0.2em] mb-4 flex items-center gap-3">
                          <span className="w-8 h-px bg-[color-mix(in_srgb,var(--lf-accent)_50%,transparent)]" />
                          {category}
                        </h3>
                        <div className="flex flex-wrap gap-x-6 gap-y-3 pl-11">
                          {names.map((name) => (
                            <span key={name} className="inline-flex items-center gap-2 text-[#e5e5e5] text-sm font-light tracking-wider">
                              <TechIcon name={name} className="h-3.5 w-3.5" />
                              {name}
                            </span>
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

                <SectionHeading className="mb-10">{labels.education}</SectionHeading>
                <CollapsibleList
                  initial={3}
                  wrapperClassName="space-y-6"
                  buttonClassName="mt-8 bg-transparent border border-[var(--lf-accent)] px-8 py-2 text-xs font-bold text-[var(--lf-accent)] hover:bg-[var(--lf-accent)] hover:text-[#0b132b] transition-all uppercase tracking-[0.2em]"
                >
                  {educations.map((edu) => (
                    <article key={edu.id} className="border border-[color-mix(in_srgb,var(--lf-accent)_20%,transparent)] p-6 bg-[#111c3d]">
                      <h3 className="text-lg font-serif text-[var(--lf-accent)] uppercase tracking-wider mb-1"><RichText text={edu.degree} /></h3>
                      <p className="text-white text-sm font-light tracking-widest uppercase mb-4"><RichText text={edu.institution} /></p>
                      <div className="flex justify-between items-center pt-4 border-t border-[color-mix(in_srgb,var(--lf-accent)_10%,transparent)] text-[10px] font-bold text-[#888] uppercase tracking-[0.2em]">
                        {(edu.startDate || edu.endDate) && (
                          <span>{formatDateRange(edu.startDate, edu.endDate, edu.startDatePrecision, edu.endDatePrecision)}</span>
                        )}
                        {edu.gpa && <span className="text-[var(--lf-accent)]">{edu.gpa}</span>}
                      </div>
                    </article>
                  ))}
                </CollapsibleList>
      </section>
    ) : null,

    certifications: certifications.length > 0 ? (
      <section key="certifications">

                <SectionHeading className="mb-10">{labels.certifications}</SectionHeading>
                <CollapsibleList
                  initial={4}
                  wrapperClassName="space-y-4"
                  buttonClassName="mt-8 bg-transparent border border-[var(--lf-accent)] px-8 py-2 text-xs font-bold text-[var(--lf-accent)] hover:bg-[var(--lf-accent)] hover:text-[#0b132b] transition-all uppercase tracking-[0.2em]"
                >
                  {certifications.map((cert) => (
                    <article key={cert.id} className="border-b border-[color-mix(in_srgb,var(--lf-accent)_20%,transparent)] pb-4 flex items-center justify-between">
                      <div>
                        <h3 className="text-sm font-serif text-[var(--lf-accent)] uppercase tracking-wider">
                          {cert.url ? (
                            <a href={cert.url} target="_blank" rel="noopener noreferrer" className="hover:text-white transition-colors">
                              {cert.name}
                            </a>
                          ) : (
                            cert.name
                          )}
                        </h3>
                        <p className="text-xs font-light text-[#a0a0a0] mt-1 tracking-widest uppercase">{cert.issuer}</p>
                      </div>
                      {cert.issueDate && (
                        <span className="text-[10px] font-bold text-[#888] uppercase tracking-[0.2em]">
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

                <SectionHeading className="mb-10">{labels.achievements}</SectionHeading>
                <CollapsibleList
                  initial={4}
                  wrapperClassName="space-y-4"
                  buttonClassName="mt-8 bg-transparent border border-[var(--lf-accent)] px-8 py-2 text-xs font-bold text-[var(--lf-accent)] hover:bg-[var(--lf-accent)] hover:text-[#0b132b] transition-all uppercase tracking-[0.2em]"
                >
                  {achievements.map((ach) => (
                    <article key={ach.id} className="border-b border-[color-mix(in_srgb,var(--lf-accent)_20%,transparent)] pb-4 flex items-start gap-4">
                      <Star className="w-4 h-4 text-[var(--lf-accent)] mt-1 shrink-0" />
                      <div>
                        <h3 className="text-sm font-serif text-[var(--lf-accent)] uppercase tracking-wider leading-snug"><RichText text={ach.title} /></h3>
                        {ach.date && (
                          <p className="text-[10px] font-bold text-[#888] mt-2 uppercase tracking-[0.2em]">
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

            <SectionHeading className="mb-12 text-center justify-center">{labels.articles}</SectionHeading>
            <CollapsibleList
              initial={4}
              wrapperClassName="grid grid-cols-1 md:grid-cols-2 gap-10"
              buttonClassName="col-span-full mt-12 mx-auto block bg-transparent border border-[var(--lf-accent)] px-10 py-3 text-xs font-bold text-[var(--lf-accent)] hover:bg-[var(--lf-accent)] hover:text-[#0b132b] transition-all uppercase tracking-[0.2em]"
            >
              {articles.map((article) => (
                <article key={article.id} className="bg-[#111c3d] border border-[color-mix(in_srgb,var(--lf-accent)_20%,transparent)] p-8 hover:border-[var(--lf-accent)] transition-all flex flex-col text-center items-center">
                  <Award className="w-6 h-6 text-[var(--lf-accent)] mb-6" />
                  <ArticleSourceLabel source={article.source} className="mb-2" />
                  <h3 className="text-xl font-serif text-[var(--lf-accent)] uppercase tracking-wider mb-4 leading-snug">
                    <a href={article.url} data-lf-track="article" data-lf-label={stripRichTextToPlain(article.title)} data-lf-id={article.id} target="_blank" rel="noopener noreferrer" className="hover:text-white transition-colors">
                      <RichText text={article.title} />
                    </a>
                  </h3>
                  {article.description && (
                    <p className="text-[#a0a0a0] text-sm leading-relaxed mb-8 grow font-light">
                      <RichText text={article.description} />
                    </p>
                  )}
                  <div className="mt-auto flex items-center justify-center gap-4 text-[10px] font-bold text-[#888] pt-6 border-t border-[color-mix(in_srgb,var(--lf-accent)_20%,transparent)] uppercase tracking-[0.2em] w-full">
                    {article.publishedAt && (
                      <span>{new Date(article.publishedAt).toLocaleDateString()}</span>
                    )}
                    {article.readTime != null && (
                      <>
                        <span className="w-1 h-1 bg-[var(--lf-accent)] rotate-45" />
                        <span>{article.readTime} MIN</span>
                      </>
                    )}
                  </div>
                </article>
              ))}
            </CollapsibleList>
      </section>
    ) : null,

    profiles: hasProfiles ? (
      <section key="profiles" id="profiles" className="scroll-mt-32">

            <div className="border-y-2 border-[var(--lf-accent)] py-16 text-center relative">
              <div className="absolute top-0 left-1/2 -translate-x-1/2 -translate-y-1/2 bg-[#0b132b] px-4">
                <Diamond className="w-6 h-6 text-[var(--lf-accent)]" />
              </div>
              <div className="absolute bottom-0 left-1/2 -translate-x-1/2 translate-y-1/2 bg-[#0b132b] px-4">
                <Diamond className="w-6 h-6 text-[var(--lf-accent)]" />
              </div>
              <h2 className="text-3xl font-serif text-[var(--lf-accent)] uppercase tracking-widest mb-10">{labels.profiles}</h2>
              <div className="flex justify-center">
                <ProfileLinksSection
                  portfolio={portfolio}
                  profiles={socialProfiles}
                  chipClassName="bg-transparent border border-[var(--lf-accent)] px-8 py-3 text-xs font-bold text-[var(--lf-accent)] hover:bg-[var(--lf-accent)] hover:text-[#0b132b] transition-all uppercase tracking-[0.2em]"
                  pillClassName="bg-transparent border border-[var(--lf-accent)] px-8 py-3 text-xs font-bold text-[var(--lf-accent)] hover:bg-[var(--lf-accent)] hover:text-[#0b132b] transition-all uppercase tracking-[0.2em]"
                  titleClassName="text-[var(--lf-accent)] font-serif uppercase tracking-wider"
                  textClassName="text-[#a0a0a0] font-light"
                />
              </div>
            </div>
      </section>
    ) : null,

    github: contributionCalendar ? (
      <section key="github" className="scroll-mt-32">

            <SectionHeading className="mb-10 text-center justify-center">{labels.github}</SectionHeading>
            <div className="bg-[#0b132b] border border-[color-mix(in_srgb,var(--lf-accent)_20%,transparent)] p-8 overflow-x-auto custom-scrollbar">
              <GitHubContributionHeatmap
                calendar={contributionCalendar}
                profileUrl={githubProfile?.url}
                username={githubProfile?.username}
                variant="modern"
                stretch
                className="mt-0 border-0 pt-0"
                frameClassName="rounded-none border-0 bg-[#0b132b] p-0 shadow-none"
                label={labels.github}
              />
            </div>
      </section>
    ) : null,
  };

  return (
    <div className={cn(TEMPLATE_CONTAINER, "min-h-screen bg-[#0b132b] text-[#e5e5e5] font-sans selection:bg-[var(--lf-accent)] selection:text-[#0b132b] overflow-hidden relative pb-20")} style={accentRootStyle(primaryColor)}>

      {/* Gatsby background pattern */}
      <div className="absolute inset-0 z-0 pointer-events-none opacity-[0.03]"
        style={{
          backgroundImage: `repeating-linear-gradient(45deg, var(--lf-accent) 25%, transparent 25%, transparent 75%, var(--lf-accent) 75%, var(--lf-accent)), repeating-linear-gradient(45deg, var(--lf-accent) 25%, #0b132b 25%, #0b132b 75%, var(--lf-accent) 75%, var(--lf-accent))`,
          backgroundPosition: `0 0, 20px 20px`,
          backgroundSize: `40px 40px`
        }}
      />
      <div className="absolute inset-0 z-0 pointer-events-none border-8 border-double border-[color-mix(in_srgb,var(--lf-accent)_20%,transparent)] m-3 md:m-8 md:border-16" />

      <div className="relative z-10 mx-auto max-w-6xl space-y-24 px-10 py-16 sm:px-12 md:px-16">

        {navbarEnabled && (
          <div className="sticky top-8 z-50 mb-16 flex min-w-0 w-full justify-center px-2">
            <TemplateNavbar
              items={sections}
              className="w-full max-w-full @md:w-auto border-y-2 border-[var(--lf-accent)] bg-[#0b132b] px-4 py-3 shadow-[0_4px_20px_rgba(0,0,0,0.5)] @md:px-8"
              linkClassName="px-2 py-1 text-[10px] @md:text-xs font-bold text-[var(--lf-accent)] hover:text-white transition-all uppercase tracking-[0.2em] relative after:content-[''] after:absolute after:bottom-0 after:left-0 after:w-full after:h-[1px] after:bg-[var(--lf-accent)] after:scale-x-0 hover:after:scale-x-100 after:transition-transform after:origin-center"
            />
          </div>
        )}

        <header className="mx-auto flex w-full min-w-0 max-w-3xl flex-col items-center pt-8 text-center">
          <div className="flex items-center gap-4 mb-8">
            <div className="h-px w-12 bg-[var(--lf-accent)]" />
            <Diamond className="w-4 h-4 text-[var(--lf-accent)]" />
            <div className="h-px w-12 bg-[var(--lf-accent)]" />
          </div>

          <h1 className="min-w-0 text-balance [overflow-wrap:anywhere] text-2xl @sm:text-4xl @md:text-5xl @lg:text-7xl font-serif text-[var(--lf-accent)] mb-6 tracking-wider uppercase font-light">
            <RichText text={portfolio.title} />
          </h1>

          {portfolio.headline && (
            <p className="text-lg md:text-xl text-[#a0a0a0] font-light mb-12 tracking-[0.15em] uppercase max-w-2xl">
              <RichText text={portfolio.headline} />
            </p>
          )}

          <div className="mb-10 flex w-full min-w-0 max-w-full flex-col items-center gap-4">
            <div className="flex w-full min-w-0 max-w-full justify-center [&>div]:w-full [&>div]:justify-center">
              <ContactChips
                portfolio={portfolio}
                chipClassName="max-w-full min-w-0 bg-transparent border border-[color-mix(in_srgb,var(--lf-accent)_50%,transparent)] hover:border-[var(--lf-accent)] px-3 py-2 text-[10px] font-bold text-[var(--lf-accent)] transition-all uppercase tracking-[0.08em] [overflow-wrap:anywhere] @sm:px-6 @sm:text-xs @sm:tracking-[0.15em]"
              />
            </div>
            <div className="flex w-full min-w-0 max-w-full justify-center [&>div]:w-full [&>div]:justify-center">
              <HeroProfileButtons
                profiles={socialProfiles}
                className="max-w-full min-w-0 bg-[var(--lf-accent)] text-[#0b132b] border border-[var(--lf-accent)] px-4 py-2 text-[10px] font-bold transition-all hover:bg-transparent hover:text-[var(--lf-accent)] uppercase tracking-[0.08em] @sm:px-8 @sm:text-xs @sm:tracking-[0.15em]"
              />
            </div>
          </div>

          {hasNonHeroSocialProfiles(socialProfiles) && (
            <div className="mt-4 w-full min-w-0 max-w-full border-t border-[color-mix(in_srgb,var(--lf-accent)_20%,transparent)] pt-6">
              <div className="flex w-full min-w-0 justify-center [&>div]:w-full [&>div]:justify-center">
                <SocialPills
                  profiles={socialProfiles}
                  showUsername
                  excludeHeroPlatforms
                  className="max-w-full min-w-0 text-[10px] font-bold text-[#888] hover:text-[var(--lf-accent)] transition-colors uppercase tracking-[0.12em] [overflow-wrap:anywhere] @sm:text-xs @sm:tracking-widest"
                />
              </div>
            </div>
          )}
        </header>

        {renderSections(resolved, "full", { ...blocks, linkedin: linkedinSection })}

        {customSections.length > 0 && customSections.map((cs) => (
          <section key={cs.id} className="scroll-mt-32">
            <SectionHeading className="mb-10">{cs.label}</SectionHeading>
            <div className="bg-[#111c3d] border border-[color-mix(in_srgb,var(--lf-accent)_20%,transparent)] p-8">
              <CustomSectionItems
                items={cs.items}
                titleClassName="text-lg font-serif text-[var(--lf-accent)] uppercase tracking-wider mb-2"
                textClassName="text-[#a0a0a0] text-sm font-light leading-relaxed"
                chipClassName="border border-[color-mix(in_srgb,var(--lf-accent)_50%,transparent)] text-[#888] text-[10px] font-bold px-3 py-1 uppercase tracking-[0.15em]"
              />
            </div>
          </section>
        ))}

      </div>
    </div>
  );
}

function SectionHeading({ children, className }: { children: React.ReactNode, className?: string }) {
  return (
    <h2 className={`text-2xl md:text-3xl font-serif text-[var(--lf-accent)] flex items-center gap-6 uppercase tracking-widest ${className || ''}`}>
      <span className="h-px grow bg-linear-to-r from-transparent to-[color-mix(in_srgb,var(--lf-accent)_50%,transparent)]" />
      {children}
      <span className="h-px grow bg-linear-to-l from-transparent to-[color-mix(in_srgb,var(--lf-accent)_50%,transparent)]" />
    </h2>
  );
}
