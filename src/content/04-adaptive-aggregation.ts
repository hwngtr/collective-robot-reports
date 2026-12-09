import { Block, type Article } from './types'

export const adaptiveAggregationArticle: Article = {
  slug: '04-adaptive-aggregation-and-cyborg-swarms',
  title: 'Finite Waiting Times Turn Blind Collisions Into Adaptive Swarms and Bio-Hybrid Control',
  subtitle: 'BEECLUST, and what happens when robots join a cockroach shelter.',
  abstract:
    'On a flat temperature plateau, a single young honeybee fails to find the 36°C optimum. A group succeeds because each bee waits longer after it bumps into peers in warmer spots. The same retention-time physics governs BEECLUST robot swarms, modeled by a Fokker-Planck delay PDE on 15 Jasmine robots, and mixed cockroach-InsBot societies, where a minority of odor-coated robots flips colony consensus: the light shelter won 27% of trials alone and 61% with odor-coated robots.',
  readMinutes: 14,
  sections: [
    {
      id: 'overview',
      title: 'Overview',
      blocks: [
        Block.Paragraph({
          text: 'Lecture 11 gives the swarm behaviour catalogue: aggregation, dispersion, sorting, stigmergic construction, 1,024-Kilobot self-assembly, stick-pulling, flocking and foraging. Local stimulus-response rules repeatedly hit scaling walls. Self-assembly has $O(N)$ waiting jams, foraging has nest congestion, and stick-pulling has deadlocks. Group size turns from a liability into an asset when positive and negative feedback balance through a simple timing rule.',
        }),
        Block.Callout({
          tone: 'Note',
          title: 'Super-linear benchmark (Lecture 11, p. 28)',
          text: 'In the Ijspeert et al. (2001) stick-pulling experiment, 4 robots achieve roughly 3× more collaborations per robot and 6× more in total than 2 robots, before interference takes over.',
        }),
        Block.Paragraph({
          text: 'Lectures 15 and 16 carry that principle from biology to validated hardware. First, BEECLUST turns blind collisions into an adaptive aggregation algorithm. It tracks shifting light optima without gradient ascent or inter-robot communication. Second, bio-hybrid (cyborg) swarms inject artificial agents into living animal groups. They use the same retention-time feedback to steer collective decisions.',
        }),
      ],
    },
    {
      id: 'beeclust',
      title:
        'BEECLUST converts a single-agent impossibility into a solvable delay-PDE swarm effect',
      blocks: [
        Block.Paragraph({
          text: 'Young honeybees under 24 hours old cannot fly or sting. They walk to find a 36°C thermal optimum and dry their wings (Lecture 15, pp. 9-11). A single bee finds the peak easily in a steep 1D corridor (10°C to 40°C). A single bee wanders blindly and fails in a dark 2D arena with a flat gradient (~30°C ambient, 36°C optimum). Many bees succeed. Individual performance rises with group size, a swarm effect.',
        }),
        Block.Paragraph({
          text: 'Schmickl and Hamann (2011; Lecture 15, pp. 17-28) distilled this into BEECLUST. Move straight and avoid walls. When you bump into another robot, stop, measure the local intensity $P(\\mathbf{R})$, wait for a finite duration $w(\\mathbf{R})$, then U-turn and resume walking.',
        }),
        Block.Math({
          tex: 'w(R) = \\frac{w_{\\max}\\,P^2(R)}{P^2(R) + c}',
          display: true,
        }),
        Block.FormulaPlot({
          tex: '\\frac{w}{w_{\\max}} = \\frac{u^2}{u^2+1}, \\quad u = \\frac{P}{\\sqrt{c}}',
          figureId: 'formula-wait',
          caption:
            'The waiting time saturates: it is half the maximum when the sensed intensity equals $\\sqrt{c}$, and approaches $w_{\\max}$ beyond it.',
        }),
        Block.Paragraph({
          text: 'On a flat plateau, $\\alpha = 0$. A moving robot therefore obeys pure diffusion, $\\dot{R}_m(t) = B F(t)$. A stopped robot obeys $\\dot{R}_s(t) = 0$. Replace discrete collisions with a macroscopic stopping rate $\\varphi(\\rho)$, which grows with local moving-robot density $\\rho$: robots stop on collisions, and collision frequency scales with density. That density dependence is the swarm nonlinearity. Eliminate the stopped density $\\rho_s$ with the waiting-time delay $w(r)$. This gives the Fokker-Planck delay PDE (Lecture 15, p. 28).',
        }),
        Block.Math({
          tex: '\\frac{\\partial \\rho_m(r, t)}{\\partial t} = \\frac{1}{2}B^2\\nabla^2\\rho_m(r, t) - \\rho_m(r, t)\\varphi(\\rho(r, t)) + \\rho_m\\bigl(r, t - w(r)\\bigr)\\varphi(\\rho(r, t - w(r)))',
          display: true,
        }),
        Block.Math({
          tex: '\\frac{\\partial \\rho_s(r, t)}{\\partial t} = \\rho_m(r, t)\\varphi(\\rho(r, t)) - \\rho_m\\bigl(r, t - w(r)\\bigr)\\varphi(\\rho(r, t - w(r)))',
          display: true,
        }),
        Block.Callout({
          tone: 'Note',
          title: 'A slide erratum worth knowing (Lecture 15, p. 28)',
          text: 'The lecture prints the diffusion term without the factor $\\frac{1}{2}$ and treats the stopping rate as constant. With constant $\\varphi$ the equations above would be linear in $\\rho_m$ and even a single robot would aggregate: it would stop at a rate that never depends on meeting anyone. The swarm nonlinearity is the density dependence: stopping happens on robot-robot collisions, whose frequency scales with local density $\\rho$, so $\\varphi(\\rho)$ grows with crowding, while $w(r)$ only sets how long stopped robots stay stopped (Schmickl & Hamann 2011, Eq. 14).'
        }),
        Block.Paragraph({
          text: "Why does BEECLUST adapt when the environment changes? Because $w(R) \\le w_{\\max}$ is strictly finite. Schmickl, Hamann, Kernbach and colleagues tested 15 Jasmine robots in a $150\\times 100\\text{ cm}$ arena. The test ran four shifting lamp phases over 720 seconds. When the bright lamp turned off, the old cluster dissolved automatically as waiting timers expired. The robots then nucleated a fresh cluster under the newly brightened lamp (Lecture 15, pp. 30-35).",
        }),
        Block.Figure({
          figureId: 'canvas-bee',
          caption:
            'Left: live 150×100 BEECLUST arena, modeled on Lecture 15, p. 30. Cobalt circles are moving robots $(\\rho_m)$. Vermilion circles are waiting robots $(\\rho_s)$. A waiting robot stopped after a robot-robot collision, for $w(R) = w_{\\max}P^2/(P^2+c)$. Right: real-time cluster counts under the Left lamp (cobalt) and the Right lamp (teal). Switch from P2 (Bright/Dim) to P3 (Dim/Bright) to watch the old cluster dissolve and re-form at the new optimum. Set $N$ to 2 to verify why a near-solo robot cannot aggregate.',
          description:
            'Arena drawing with lamp intensities, a named waiting radius, and clustered and waiting robot shapes.',
        }),
        Block.Figure({
          figureId: 'canvas-bee-ts',
          caption:
            'Left: live 150×100 BEECLUST arena, modeled on Lecture 15, p. 30. Cobalt circles are moving robots $(\\rho_m)$. Vermilion circles are waiting robots $(\\rho_s)$. A waiting robot stopped after a robot-robot collision, for $w(R) = w_{\\max}P^2/(P^2+c)$. Right: real-time cluster counts under the Left lamp (cobalt) and the Right lamp (teal). Switch from P2 (Bright/Dim) to P3 (Dim/Bright) to watch the old cluster dissolve and re-form at the new optimum. Set $N$ to 2 to verify why a near-solo robot cannot aggregate.',
          description: 'Blue and teal cluster-count traces with lamp-phase flip markers.',
        }),
      ],
    },
    {
      id: 'cyborg-swarms',
      title: "A minority of odor-coated robots flips a cockroach colony's collective shelter choice",
      blocks: [
        Block.Paragraph({
          text: 'Lecture 16 extends the cyborg concept of Clynes and Kline (1960). The concept moves from a single organism to a mixed society of animals and robots. Sato et al. give one example of the single organism: a 422 mg implantable cyborg beetle (pp. 5-8). Mixed societies include Project ASSISI with honeybees and fish, Poul-Bot with chicks, and Halloy et al. (2007) with cockroaches and InsBots.',
        }),
        Block.Paragraph({
          text: 'Cockroaches prefer darker shelters. Social retention amplifies their consensus. In Table S3 of Halloy et al. (Lecture 16, p. 19), the per-individual exit rate $Q$ drops 22-fold. It is $0.066\\text{ s}^{-1}$ for a lone cockroach and $0.003\\text{ s}^{-1}$ when 6 cockroaches share a shelter. In Amé et al. (2006) and Halloy et al. (2007, Science), shelter populations $x_i$ (cockroaches, total $C$) and $r_i$ (robots, total $M$) obey coupled rate equations. Entrance $R_i$ is crowding-limited and exit $Q_i$ is socially damped.',
        }),
        Block.Math({
          tex: '\\frac{dx_i}{dt} = R_i x_e - Q_i x_i, \\qquad R_i = \\mu_i\\left(1 - \\frac{x_i + \\omega r_i}{S_i}\\right), \\qquad Q_i = \\frac{\\theta_i}{1 + \\rho\\left(\\dfrac{x_i + \\beta r_i}{S_i}\\right)^n}',
          display: true,
        }),
        Block.Callout({
          tone: 'Note',
          title: 'Notation check (Lecture 16, p. 18)',
          text: 'As printed in Lecture 16, p. 18, the leaving rate is $Q_i = \\theta_i / (1 + \\rho((x_i + \\beta r_i)/S_i)^n)$: crowding suppresses leaving, matching Halloy et al. (2007). Page 19 carries only minor index typos; the formula itself is correct.',
        }),
        Block.FormulaPlot({
          tex: '\\frac{Q}{\\theta} = \\frac{1}{1 + u^n}, \\quad u = \\frac{x + \\beta r}{S}',
          figureId: 'formula-exit',
          caption:
            'The exit rate is half its empty-shelter value at capacity, then falls with crowding: the social damping that keeps a shelter occupied.',
        }),
        Block.Paragraph({
          text: "Halloy et al. coated 4 InsBot robots with male cockroach identity pheromone. This raised the cross-species social coupling $\\beta$. They programmed the robots to prefer the lighter shelter. The mixed group held the total at 16: 12 cockroaches plus 4 robots, against a 16-cockroach control. The lighter shelter won 61% of trials with robots and 27% without (Lecture 16, p. 21). The rate equations below are a deterministic mean-field approximation, so their settled occupancy split is not the 61% stochastic trial win rate. The robots did not herd or physically force the insects. They altered the local retention rate $Q_i$ until the colony's own positive feedback did the rest.",
        }),
        Block.Figure({
          figureId: 'canvas-cyb-ode',
          caption:
            'Deterministic mean-field rate equations for $C = 16 - M$ cockroaches and $M$ InsBots (group size held at 16) over 0 to 180 minutes at the selected $\\beta$. Light shelter teal, dark shelter cobalt, robots vermilion dashed. The settled curves are a population split, not the 61% of trials won by the light shelter in Halloy et al. (2007).',
          description: 'Light and dark shelter occupancy and robot count over 180 minutes.',
        }),
        Block.Figure({
          figureId: 'canvas-cyb-sweep',
          caption:
            'Steady-state light-shelter share against pheromone acceptance $\\beta$ for the selected robot count $M$ (cockroaches $C = 16 - M$) and the no-robot reference. With unscented robots ($\\beta = 0$) the colony stays in the dark shelter; with odor coating ($\\beta \\ge 1$), 4 InsBots among 12 cockroaches tip the colony into the light.',
          description:
            'Final light shelter fraction against pheromone acceptance for the selected robot count and no robots.',
        }),
      ],
    },
    {
      id: 'limits-and-open-questions',
      title: 'Limits and open questions',
      blocks: [
        Block.Paragraph({
          text: 'BEECLUST and bio-hybrid shelter steering both show that tiny local rules can govern macroscopic spatial order. Each also faces clear engineering boundaries. BEECLUST requires an inter-robot collision rate high enough to nucleate clusters without jamming the arena. Its macro Fokker-Planck delay PDE breaks down at very low robot counts, where finite-size fluctuations dominate. In bio-hybrid swarms, physical acceptance is fragile. Robots must match chemical cues (male cockroach odor), thermal or vibrational language (ASSISI honeybees), or acoustic imprinting (the 16-microphone array of Poul-Bot). They must also keep hardware safe and non-invasive.',
        }),
        Block.Paragraph({
          text: "Together, all four articles trace a single mathematical arc across the VGU course. Part I starts with one robot's nonholonomic wheel geometry and pose belief $bel(x_t)$. Part II continues with the population fractions $s(t)$ and spatial densities $\\rho(\\mathbf{r}, t)$ of self-organized and bio-hybrid swarms.",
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
            'Schmickl, T., & Hamann, H. (2011). BEECLUST: A swarm algorithm derived from honeybees. In Bio-inspired Computing and Communication Networks, 95-137. (Lecture 15.)',
            'Halloy, J., Sempo, G., Caprari, G., Rivault, C., Asadpour, M., Tâche, F., et al. (2007). Social integration of robots into groups of cockroaches to control self-organized choices. Science, 318(5853), 1155-1158. (Lecture 16, pp. 13-24.)',
            'Amé, J.-M., Halloy, J., Rivault, C., Detrain, C., & Deneubourg, J.-L. (2006). Collegial decision making based on social amplification leads to optimal group formation. PNAS, 103(15), 5835-5840. (Lecture 16, p. 20.)',
            'Sato, H., Berry, C. W., Casey, B. E., Lavella, G., Yao, Y., VandenBrooks, J. M., & Maharbiz, M. M. (2008). A cyborg beetle: Insect flight control through an implantable, tetherless microsystem. IEEE MEMS 2008, 164-167. (Lecture 16, pp. 5-8.)',
            'Gribovskiy, A., Halloy, J., Deneubourg, J.-L., Bleuler, H., & Mondada, F. (2010). Towards mixed societies of chickens and robots. IEEE/RSJ IROS 2010, 4722-4728. (Lecture 16, pp. 25-26.)',
            'Brambilla, M., Ferrante, E., Birattari, M., & Dorigo, M. (2013). Swarm robotics: A review from the swarm engineering perspective. Swarm Intelligence, 7(1), 1-41; Ijspeert, A. J., et al. (2001). Autonomous Robots, 11, 149-171. (Lecture 11.)',
          ],
        }),
      ],
    },
  ],
}
