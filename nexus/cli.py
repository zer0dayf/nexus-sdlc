from __future__ import annotations

import asyncio
from pathlib import Path
from typing import Optional

import typer
from rich.console import Console
from rich.table import Table
from rich.markdown import Markdown

from nexus.core.workflow.engine import WorkflowEngine
from nexus.core.workflow.template import WorkflowTemplate

app = typer.Typer(name="nexus", help="Nexus-SDLC: AI-powered SDLC orchestration")
console = Console()


@app.command()
def run(
    template: str = typer.Argument(..., help="Template ID (e.g. security_first_dev)"),
    input_text: str = typer.Option(..., "--input", "-i", help="Task description"),
    context_file: Optional[Path] = typer.Option(None, "--context", "-c", help="JSON context file"),
    directive: Optional[list[str]] = typer.Option(
        None, "--directive", "-d",
        help="Stage directive: 'stage_name:content' (can be repeated)"
    ),
    stream: bool = typer.Option(True, "--stream/--no-stream", help="Stream stage output"),
) -> None:
    """Execute a Nexus workflow from the CLI."""
    asyncio.run(_run(template, input_text, context_file, directive or [], stream))


async def _run(
    template_id: str,
    input_text: str,
    context_file: Optional[Path],
    directives: list[str],
    stream: bool,
) -> None:
    from nexus.core.human_loop.steering import DirectiveStore, StageDirective

    # Load template
    templates_dir = Path(__file__).parent / "core" / "workflow" / "templates"
    yaml_path = templates_dir / f"{template_id}.yaml"
    if not yaml_path.exists():
        hub_path = Path(__file__).parent / "hub" / f"{template_id}.yaml"
        if not hub_path.exists():
            console.print(f"[red]Template '{template_id}' not found.[/red]")
            raise typer.Exit(1)
        yaml_path = hub_path

    template = WorkflowTemplate.from_yaml(yaml_path)
    console.print(f"\n[bold green]▶ Running:[/bold green] {template.name}")
    console.print(f"[dim]Stages: {' → '.join(template.stages.keys())}[/dim]\n")

    # Context
    context = {}
    if context_file:
        import json
        with open(context_file) as f:
            context = json.load(f)

    # Directives
    directive_store = DirectiveStore()
    import uuid
    wf_id = str(uuid.uuid4())
    for d in directives:
        if ":" not in d:
            console.print(f"[yellow]Invalid directive format (expected 'stage:content'): {d}[/yellow]")
            continue
        stage, content = d.split(":", 1)
        directive_store.add_directive(
            StageDirective.create(workflow_id=wf_id, stage_name=stage.strip(), content=content.strip())
        )

    engine = WorkflowEngine(directive_store=directive_store)

    if stream:
        total_cost = 0.0
        async for result in engine.stream(template, input_text, context, wf_id):
            status_color = "green" if result.status.value == "completed" else "red"
            console.print(
                f"[{status_color}]✓[/{status_color}] [bold]{result.stage_name}[/bold] "
                f"→ next: [cyan]{result.next_stage or 'END'}[/cyan]"
            )
            if result.agent_output:
                total_cost += result.agent_output.cost_usd
                preview = result.agent_output.content[:300].replace("\n", " ")
                console.print(f"  [dim]{preview}...[/dim]")
                console.print(f"  [yellow]Cost: ${result.agent_output.cost_usd:.6f}[/yellow]\n")
        console.print(f"\n[bold]Total cost: [yellow]${total_cost:.4f}[/yellow][/bold]")
    else:
        state = await engine.run(template, input_text, context, wf_id)
        console.print(Markdown(state.final_output))
        console.print(f"\n[bold]Status:[/bold] {state.status}")
        console.print(f"[bold]Total cost:[/bold] [yellow]${state.total_cost_usd:.4f}[/yellow]")


@app.command()
def templates() -> None:
    """List available workflow templates."""
    templates_dir = Path(__file__).parent / "core" / "workflow" / "templates"
    hub_dir = Path(__file__).parent / "hub"

    table = Table(title="Available Templates")
    table.add_column("ID", style="cyan")
    table.add_column("Name", style="bold")
    table.add_column("Tags")
    table.add_column("Source")

    for source_dir, source_label in [(templates_dir, "built-in"), (hub_dir, "hub")]:
        for yaml_file in sorted(source_dir.glob("*.yaml")):
            try:
                t = WorkflowTemplate.from_yaml(yaml_file)
                table.add_row(t.id, t.name, ", ".join(t.tags), source_label)
            except Exception:
                pass

    console.print(table)


@app.command()
def serve(
    host: str = typer.Option("0.0.0.0", "--host"),
    port: int = typer.Option(8000, "--port"),
    reload: bool = typer.Option(False, "--reload"),
) -> None:
    """Start the Nexus API server."""
    import uvicorn
    uvicorn.run("nexus.api.main:app", host=host, port=port, reload=reload)


if __name__ == "__main__":
    app()
