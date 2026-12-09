import { Block, type Article } from './types'

export const swarmDynamicsArticle: Article = {
  slug: '03-micro-macro-swarm-dynamics',
  title:
    'Pure Positive Feedback Freezes Swarms; State-Dependent Feedback Keeps Consensus Alive',
  subtitle: 'Urn models, phase transitions and area estimation from local encounters.',
  abstract:
    "Swarm tasks are defined at the macro level, yet every robot executes only a local micro rule. This report traces binary consensus from Lecture 10's majority rule, through Buffon's-needle local sampling and Fokker-Planck dimension reduction, to Lecture 14's Swarm Urn Model. It shows why pure positive feedback creates dead absorbing states, and why state-dependent feedback $P_{FB}(s,\\Phi) = \\Phi\\sin(\\pi s)$ reproduces the dynamic, switchable coherence of marching locusts.",
  readMinutes: 10,
  sections: [
    {
      id: 'micro-macro-gap',
      title: 'The micro-macro gap',
      blocks: [
        Block.Paragraph({
          text: "How do you build a reliable collective system from simple, unreliable agents? Lecture 9 (p. 16) opens Part II with that single question. A swarm achieves robustness, flexibility, and scalability only when agents rely on local interactions and bounded density $\\rho = N/A$. Central bottlenecks break that rule, and they trigger Gunther's Universal Scalability Law coherency penalty $\\beta N(N-1)$ (Lecture 9, p. 43). Tasks live at the macro level, but code runs at the micro level. Every swarm engineer must therefore bridge the micro-macro gap.",
        }),
        Block.Callout({
          tone: 'Note',
          title: 'Dimension reduction (Lecture 13, pp. 5-8)',
          text: 'A 2D swarm of $N$ robots occupies a $5N$-dimensional configuration space $\\Gamma$ (position, velocity, internal state). Modeling seeks a map $f: \\Gamma \\to \\Phi$ ($\\dim\\Phi \\ll 5N$) whose macro dynamics $h$ commute with micro evolution $g$: $h(f(\\gamma_t)) = f(g(\\gamma_t))$.',
        }),
        Block.Paragraph({
          text: 'Lecture 10 constructs the simplest possible bridge. $N$ robots split between states $A$ and $B$, with global fraction $\\alpha = a/N$. Each robot samples $|\\mathcal{N}| = 2$ neighbors and adopts the local majority. Under the well-mixed assumption, the expected drift is:',
        }),
        Block.Math({
          tex: '\\frac{\\Delta\\alpha}{\\Delta t} = \\frac{1}{N}\\left[(1-\\alpha)\\alpha^2 - \\alpha(1-\\alpha)^2\\right] = \\frac{1}{N}\\alpha(1-\\alpha)(2\\alpha - 1)',
          display: true,
        }),
        Block.Paragraph({
          text: "Lecture 10's self-organization audit (p. 14) immediately catches a flaw. This majority rule has positive feedback, fluctuations, and multiple interactions, yet it lacks negative feedback and exploration. Once the swarm hits $\\alpha = 0$ or $\\alpha = 1$, it freezes forever in an absorbing state. Real biological swarms do not behave that way. In Yates et al. (2009, PNAS; Lecture 14, pp. 37-41), desert locusts marching in a ring arena maintain strong directional consensus without ever reaching 100% alignment. At low densities they spontaneously reverse direction every 2 to 3 hours.",
        }),
      ],
    },
    {
      id: 'state-dependent-feedback',
      title:
        'State-dependent feedback splits consensus into a supercritical transition at $\\Phi = 0.5$',
      blocks: [
        Block.Paragraph({
          text: 'Lecture 14 (pp. 44-63) explains this mechanism with three urn models of $N = 64$ marbles ($s(t) =$ fraction of state $A$):',
        }),
        Block.List({
          ordered: false,
          items: [
            'Ehrenfest urn (1907): Pure negative feedback ($P_{FB} = 0$). Drawing a marble and flipping its color drives $s(t) \\to 0.5$ and maximizes Shannon entropy $H(t) = -s\\log_2 s - (1-s)\\log_2(1-s)$. No consensus can form.',
            "Eigen urn (1993): Pure positive feedback ($P_{FB} = 1$). Drawing a marble and converting an opposite marble creates consensus, but $s = 0$ and $s = 1$ are absorbing traps. The failure mode is identical to Lecture 10's majority rule.",
            'Swarm Urn Model (Hamann, 2018; Lecture 14, pp. 60-63): Sets the positive-feedback probability to $P_{FB}(s, \\Phi) = \\Phi\\sin(\\pi s)$. Near the tie ($s \\approx 0.5$), $\\sin(\\pi s) \\approx 1$ triggers strong positive feedback that breaks symmetry. Near unanimity ($s \\to 0$ or $1$), $\\sin(\\pi s) \\to 0$ restores negative feedback and keeps consensus dynamic:',
          ],
        }),
        Block.Math({
          tex: 'P_{FB}(s, \\Phi) = \\Phi\\sin(\\pi s), \\qquad \\Delta s(s) = 4\\left(\\Phi\\sin(\\pi s) - \\frac{1}{2}\\right)\\left(s - \\frac{1}{2}\\right)',
          display: true,
        }),
        Block.FormulaPlot({
          tex: 'P_{FB}(s) = \\Phi\\sin(\\pi s)',
          figureId: 'formula-feedback',
          caption:
            'At $\\Phi = 1.0$ the feedback curve reaches one half only near the edges; at $\\Phi = 0.75$ it crosses at $s \\approx 0.23$, where the stable branches sit.',
        }),
        Block.Paragraph({
          text: "Setting $\\Delta s(s) = 0$ reveals the exact threshold. For $\\Phi \\le 0.5$, the tie $s = 0.5$ is the sole stable equilibrium. For $\\Phi > 0.5$ (such as the lecture's $\\Phi = 0.75$), $s = 0.5$ turns unstable, and two symmetric, non-absorbing stable equilibria appear at $s^* = \\frac{1}{\\pi}\\arcsin\\!\\left(\\frac{1}{2\\Phi}\\right)$ and $1 - s^*$. For $\\Phi = 0.75$, those equilibria sit at $s^* \\approx 0.23$ and $0.77$. Alignment is strong, but finite-size noise can still trigger spontaneous switches when $N$ is small. This matches the locust ring experiments.",
        }),
        Block.Callout({
          tone: 'Note',
          title: 'A slide erratum worth knowing (Lecture 14)',
          text: 'Lecture 14 writes the drift as $\\Delta s(s) = 4(P_{FB} - \\frac{1}{2})(s - \\frac{1}{2})$ for single marble steps. The expected change in count is $\\Delta B = N\\Delta s$, so the per-capita drift $\\Delta s$ itself scales as $1/N$. The plate below therefore plots $N\\Delta s$; the equilibria are unchanged.',
        }),
        Block.FormulaPlot({
          tex: '\\Delta s = 4\\left(\\Phi\\sin(\\pi s) - \\tfrac{1}{2}\\right)\\left(s - \\tfrac{1}{2}\\right)',
          figureId: 'formula-drift',
          caption:
            'The drift multiplied by $N$ (the lecture axis) vanishes at three points: two stable equilibria that pull inward, and the unstable tie between them.',
        }),
        Block.Figure({
          figureId: 'canvas-phase',
          caption:
            'Pitchfork diagram: equilibrium fraction $s^*$ against feedback intensity $\\Phi$ (vertical axis). Solid outer branches are stable, the dashed middle branch is unstable above $\\Phi = 0.5$, and the horizontal cursor marks the selected $\\Phi$ slider.',
          description:
            'Equilibrium fraction against feedback intensity with the selected-Phi cursor.',
        }),
        Block.Figure({
          figureId: 'canvas-traj',
          caption:
            'Five stochastic urn trajectories $s(t)$ over 200 draws from the tie at the selected $\\Phi$ and swarm size $N$. Positive feedback pulls the runs apart; because feedback vanishes near unanimity, runs can still switch sides.',
          description:
            'Five stochastic urn trajectories from s = 0.5.',
        }),
      ],
    },
    {
      id: 'local-sampling',
      title: 'Local sampling turns path intersections into global geometry without sensors',
      blocks: [
        Block.Paragraph({
          text: "Every rate equation above relies on the well-mixed assumption: an agent's local sample equals the global state. Lecture 12 tests when local sampling works and when it misleads. A robot's neighborhood is an accidental, nonprobability sample, so naive polling suffers selection bias. The 1936 Literary Digest poll of 2.4 million respondents still predicted the wrong president (Lecture 12, p. 11). In moving locust swarms, same-state clustering makes left-goers overestimate left-goers: whenever the local estimate satisfies $\\hat{s} < 0.8$, the locust biases it downward, $\\hat{s}' = \\hat{s} - 0.01$ (Lecture 12, p. 29; Yates et al. 2009).",
        }),
        Block.Paragraph({
          text: "Local sampling can also solve global geometric problems with zero range sensors. Mallon and Franks (2000; Lecture 12, pp. 17-26) showed how Leptothorax albipennis scout ants compare dark rock crevices using Buffon's needle. On Visit 1, a scout lays an individual pheromone trail of length $L_1$. On Visit 2, it walks a second path of length $L_2$ and counts how many times $k$ it crosses its own Visit 1 trail. Geometric probability (generalized to curved paths by Ramaley, 1969) turns that crossing count into an estimate of the nest's 2D area $A$. Binomial sampling uncertainty over $n$ independent walk pairs shrinks as $1/\\sqrt{n}$:",
        }),
        Block.Math({
          tex: 'P = \\frac{2b}{s\\pi}, \\qquad A = \\frac{2 L_1 L_2}{k\\pi}, \\qquad \\text{95\\% CI: } P \\pm 1.96\\sqrt{\\frac{P(1-P)}{n}}',
          display: true,
        }),
        Block.Callout({
          tone: 'Note',
          title: 'Experimental result (Mallon & Franks, 2000; L12 p. 26)',
          text: 'When offered a standard nest versus a 5/8-area nest, Leptothorax colonies chose the larger standard nest 15 out of 15 times, even when lighting and entrance geometry were held constant.',
        }),
        Block.Figure({
          figureId: 'canvas-buffon',
          caption:
            'Simulated Leptothorax scout nest-area estimation (Mallon & Franks, 2000; Lecture 12, pp. 21-26). Cobalt polyline: Visit 1 pheromone trail ($L_1$). Vermilion polyline: Visit 2 sensing path ($L_2$). Teal circles mark every local intersection ($n$). Switching from the standard nest to the 5/8 nest raises crossing counts for identical path lengths; increasing $L_1, L_2$ reduces variance in $\\hat{A}$ at the cost of exploration time.',
          description: 'Nest probe lines and scout trail with local crossings marked.',
        }),
      ],
    },
    {
      id: 'continuum-pdes-and-geometric-graphs',
      title: 'Continuum PDEs and geometric graphs complete the micro-macro toolkit',
      blocks: [
        Block.Paragraph({
          text: 'When space cannot be averaged out by a well-mixed urn, Lecture 13 supplies two spatial formalisms. First, a single noisy robot obeys the Langevin stochastic differential equation $\\dot{\\mathbf{R}}(t) = \\mathbf{A}(\\mathbf{R}, t) + B(\\mathbf{R}, t)\\mathbf{F}(t)$. This lifts directly to the Fokker-Planck PDE for the macroscopic swarm density $\\rho(\\mathbf{r}, t)$ (Lecture 13, pp. 50-53):',
        }),
        Block.Math({
          tex: '\\frac{\\partial \\rho(\\mathbf{r}, t)}{\\partial t} = -\\nabla\\cdot\\bigl(\\mathbf{A}(\\mathbf{r}, t)\\,\\rho(\\mathbf{r}, t)\\bigr) + \\frac{Q}{2}\\nabla^2\\bigl(B^2(\\mathbf{r}, t)\\,\\rho(\\mathbf{r}, t)\\bigr)',
          display: true,
        }),
        Block.Paragraph({
          text: 'Second, when communication range $r$ determines who interacts with whom, swarm topology is governed not by independent Erdős-Rényi graphs $G(X; p)$, but by Random Geometric Graphs $G(X; r)$. An edge exists if and only if $\\|x - y\\| \\le r$ (Lecture 13, p. 58). Unlike Erdős-Rényi edges, geometric edges are spatially correlated by the triangle inequality. This creates clustered cliques and a sharp percolation threshold for global connectivity.',
        }),
      ],
    },
    {
      id: 'limits-and-open-questions',
      title: 'Limits and open questions',
      blocks: [
        Block.Paragraph({
          text: 'All three modeling layers in this article trade detail for tractability. Non-spatial urn and rate equations (Lerman & Galstyan, 2002) ignore physical crowding and spatial clustering. Fokker-Planck PDEs assume large $N$ and smooth densities. Random geometric graphs treat agents as static points rather than moving trajectories. Furthermore, as Lecture 13 (pp. 29-30) notes, no general macro-to-micro compiler yet exists that automatically synthesizes local robot code from an arbitrary global specification. Two symbol cautions: $\\Phi$ here is feedback intensity, not the stopping rate $\\varphi$ of Article 4. This layer also leaves out, by design: SLAM and FastSLAM, KLD-sampling particle counts, synchro-drive and Swedish-wheel kinematics beyond classification, Bug algorithms and VFH detail, stick-pulling, UCB1 task partitioning, cricket phonotaxis, and voting theory (Arrow, Condorcet) beyond the urn model.',
        }),
        Block.Paragraph({
          text: 'Can a real physical swarm actually be engineered from a biological mechanism, modelled with a Fokker-Planck PDE, and validated against hardware experiments? And what happens when robots join living animal societies directly? Those two questions close the course in Article 4: Adaptive Aggregation & Cyborg Swarms.',
        }),
      ],
    },
    {
      id: 'references',
      title: 'References',
      blocks: [
        Block.List({
          ordered: true,
          items: [
            'Hamann, H. (2018). Swarm Robotics: A Formal Approach. Springer. (Primary source for swarm properties, USL, micro-macro modeling, and the Swarm Urn Model in Lectures 9, 13, and 14.)',
            "Mallon, E. B., & Franks, N. R. (2000). Ants estimate area using Buffon's needle. Proceedings of the Royal Society of London B, 267(1445), 765-770. (Lecture 12, pp. 17-26.)",
            'Yates, C. A., Erban, R., Escudero, C., Couzin, I. D., Buhl, J., Kevrekidis, I. G., Maini, P. K., & Sumpter, D. J. T. (2009). Inherent noise can facilitate coherence in collective swarm motion. PNAS, 106(14), 5464-5469. (Lecture 14, pp. 37-41.)',
            'Lerman, K., & Galstyan, A. (2002). Mathematical model of foraging in a group of robots: Effect of interference. Autonomous Robots, 13(2), 127-141. (Lecture 13, pp. 36-41.)',
            'Gunther, N. J. (2007). Guerrilla Capacity Planning. Springer. (Universal Scalability Law, Lecture 9, pp. 43-45.)',
            'Ehrenfest, P., & Ehrenfest, T. (1907). Über zwei bekannte Einwände gegen das Boltzmannsche H-Theorem. Physikalische Zeitschrift, 8, 311-314; Eigen, M., & Winkler, R. (1993). Laws of the Game. Princeton University Press. (Lecture 14, pp. 44-55.)',
          ],
        }),
      ],
    },
  ],
}
