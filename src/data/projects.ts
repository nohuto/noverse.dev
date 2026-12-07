import records from './projects.json';

export interface Project {
  repo?: string;
  title: string;
  href?: string;
  description?: string;
  image?: string;
  imageLight?: string;
  video?: string;
  section?: string;
  home?: { order: number };
}

export const projects: Project[] = records.map((project) =>
  project.description
    ? { ...project, description: project.description.replaceAll('...', '…') }
    : project,
);

export const projectsIn = (section: string) =>
  projects.filter((project) => (project.section || 'active') === section);

export const hasMedia = (project: Project) =>
  Boolean(project.image || project.video);
