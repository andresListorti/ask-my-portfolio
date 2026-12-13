// The one page: who the author is, the chat, and the same facts readable without a wallet or JavaScript.
import { z } from 'zod';
import { PortfolioChat } from '../components/PortfolioChat.tsx';
import { background, projects } from '../content/profile.ts';
import type { ProjectStatus } from '../content/profile.ts';

const SOURCE_URL = 'https://github.com/andresListorti/ask-my-portfolio';

const STATUS_LABEL: Record<ProjectStatus, string> = {
  production: 'In production',
  live: 'Live',
  'live-test-payments': 'Live, payments in test mode',
  'daily-use': 'Private tool in daily use',
  'in-development': 'In development, demo data only',
  demo: 'Demo, not in production',
};

const contact = z.object({ portfolio: z.string(), github: z.string(), linkedin: z.string() }).parse(background.contact);

export default function Page() {
  return (
    <>
      <header>
        <h1>Andrés Listorti</h1>
        <p className="role">AI-Native Full Stack Engineer</p>
        <p>
          Ask about his work below: your own AI account writes the answer, and this site holds no AI provider key
          and pays nothing for it.
        </p>
      </header>

      <main>
        <section aria-labelledby="ask">
          <h2 id="ask">Ask about his work</h2>
          <PortfolioChat />
          <noscript>
            <p>JavaScript is off, so the chat cannot run. Everything about the projects is listed below.</p>
          </noscript>
        </section>

        <section aria-labelledby="projects">
          <h2 id="projects">Projects</h2>
          <ul className="projects">
            {projects.map((project) => (
              <li key={project.id}>
                <h3>{project.title}</h3>
                <p className="meta">
                  <span className="status">{STATUS_LABEL[project.status]}</span>
                  <span>{project.kind}</span>
                  <span>{project.year}</span>
                </p>
                <p>{project.summary}</p>
                <p className="stack">{project.stack.join(', ')}</p>
                {(project.liveUrl !== undefined || project.codeUrl !== undefined) && (
                  <p className="links">
                    {project.liveUrl !== undefined && (
                      <a href={project.liveUrl}>Visit<span className="sr-only"> {project.title}</span></a>
                    )}
                    {project.codeUrl !== undefined && (
                      <a href={project.codeUrl}>Code<span className="sr-only"> of {project.title}</span></a>
                    )}
                  </p>
                )}
              </li>
            ))}
          </ul>
        </section>

        <section aria-labelledby="built">
          <h2 id="built">How it is built</h2>
          <p>
            A Next.js page with a small read-only MCP server that hands the model the published facts. The chat and
            the connection to your AI account come from <a href="https://github.com/tensorpass/aiconnect">TensorPass
            AI Connect</a>.
          </p>
          <ul>
            <li><a href={SOURCE_URL}>Source code</a></li>
            <li><a href={`${SOURCE_URL}/tree/main/evals`}>Evaluations</a></li>
          </ul>
          <p>This is an independent project, not an official TensorPass site.</p>
        </section>
      </main>

      <footer>
        <h2>Contact</h2>
        <ul className="contact">
          <li><a href={contact.portfolio}>Portfolio</a></li>
          <li><a href={contact.github}>GitHub</a></li>
          <li><a href={contact.linkedin}>LinkedIn</a></li>
        </ul>
      </footer>
    </>
  );
}
