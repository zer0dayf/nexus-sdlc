import asyncio
import pytest

from nexus.core.human_loop.steering import DirectiveStore, StageDirective, ApprovalStatus


def test_directive_store_returns_correct_stage():
    store = DirectiveStore()
    store.add_directive(StageDirective.create(
        workflow_id="wf-1", stage_name="qa_testing",
        content="Apply MIL-STD security standards."
    ))
    store.add_directive(StageDirective.create(
        workflow_id="wf-1", stage_name="development",
        content="Follow HIPAA coding guidelines."
    ))

    qa_directives = store.get_directives("wf-1", "qa_testing")
    assert len(qa_directives) == 1
    assert "MIL-STD" in qa_directives[0].content

    dev_directives = store.get_directives("wf-1", "development")
    assert len(dev_directives) == 1
    assert "HIPAA" in dev_directives[0].content

    arch_directives = store.get_directives("wf-1", "architecture")
    assert len(arch_directives) == 0


def test_directive_prompt_returns_none_when_empty():
    store = DirectiveStore()
    result = store.get_directive_prompt("wf-1", "nonexistent")
    assert result is None


@pytest.mark.asyncio
async def test_approval_gate_resolves_when_approved():
    store = DirectiveStore()

    async def approve_after_short_delay():
        await asyncio.sleep(0.05)
        pending = store.list_pending_approvals("wf-1")
        assert len(pending) == 1
        store.resolve_approval(pending[0].request_id, approved=True, comment="LGTM")

    task = asyncio.create_task(approve_after_short_delay())

    gate = await store.request_approval(
        workflow_id="wf-1",
        stage_name="production_prep",
        agent_name="DevOps Engineer",
        summary="Deployment config ready",
        full_output="Dockerfile + docker-compose.yml",
        timeout_seconds=5.0,
    )

    await task
    assert gate.approved is True
    assert gate.comment == "LGTM"
    assert gate.request.status == ApprovalStatus.APPROVED


@pytest.mark.asyncio
async def test_approval_gate_times_out():
    store = DirectiveStore()
    gate = await store.request_approval(
        workflow_id="wf-timeout",
        stage_name="deploy",
        agent_name="Agent",
        summary="Test",
        full_output="Output",
        timeout_seconds=0.1,
    )
    assert gate.approved is True  # auto-approved on timeout
    assert gate.request.status == ApprovalStatus.TIMED_OUT
