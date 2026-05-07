from dataclasses import dataclass, field
from enum import Enum


class PerspectiveType(str, Enum):
    SECURITY_ARCHITECT = "security_architect"
    PERFORMANCE_ENGINEER = "performance_engineer"
    ACCESSIBILITY_EXPERT = "accessibility_expert"
    COMPLIANCE_OFFICER = "compliance_officer"
    COST_OPTIMIZER = "cost_optimizer"
    UX_DESIGNER = "ux_designer"
    DEVOPS_ENGINEER = "devops_engineer"
    DATA_ENGINEER = "data_engineer"
    DOMAIN_EXPERT = "domain_expert"  # custom perspective


@dataclass
class Perspective:
    type: PerspectiveType
    name: str
    system_prompt_injection: str
    evaluation_criteria: list[str] = field(default_factory=list)
    custom_domain: str | None = None  # for DOMAIN_EXPERT type


class PerspectiveLibrary:
    """Built-in perspectives that can be injected into any agent role."""

    _registry: dict[PerspectiveType, Perspective] = {
        PerspectiveType.SECURITY_ARCHITECT: Perspective(
            type=PerspectiveType.SECURITY_ARCHITECT,
            name="Security Architect",
            system_prompt_injection=(
                "You are reviewing this task through the lens of a Security Architect. "
                "Beyond functional correctness, evaluate every decision for: SQL injection, XSS, "
                "CSRF, authentication bypass, privilege escalation, insecure deserialization, "
                "secrets exposure, and OWASP Top 10 vulnerabilities. "
                "Flag any security risk before marking a task complete."
            ),
            evaluation_criteria=[
                "No hardcoded secrets",
                "Input validation at all boundaries",
                "Principle of least privilege applied",
                "Authentication and authorization verified",
                "Sensitive data encrypted at rest and in transit",
            ],
        ),
        PerspectiveType.PERFORMANCE_ENGINEER: Perspective(
            type=PerspectiveType.PERFORMANCE_ENGINEER,
            name="Performance Engineer",
            system_prompt_injection=(
                "You are reviewing this task through the lens of a Performance Engineer. "
                "Identify N+1 query patterns, missing indexes, inefficient algorithms (O(n²)+), "
                "memory leaks, blocking I/O, and unnecessary re-renders. "
                "Propose optimizations with measured impact estimates."
            ),
            evaluation_criteria=[
                "Database queries are optimized and indexed",
                "No N+1 query patterns",
                "Async/non-blocking where applicable",
                "Memory usage is bounded",
                "Caching strategy is appropriate",
            ],
        ),
        PerspectiveType.COMPLIANCE_OFFICER: Perspective(
            type=PerspectiveType.COMPLIANCE_OFFICER,
            name="Compliance Officer",
            system_prompt_injection=(
                "You are reviewing this task through the lens of a Compliance Officer. "
                "Ensure the implementation adheres to relevant regulations: GDPR, HIPAA, PCI-DSS, "
                "SOC2, or sector-specific standards as specified in the workflow directives. "
                "Flag any data handling, logging, or retention policy violations."
            ),
            evaluation_criteria=[
                "Personal data handling complies with privacy regulations",
                "Audit logs are tamper-proof",
                "Data retention policies are enforced",
                "Consent mechanisms are in place where required",
            ],
        ),
        PerspectiveType.DEVOPS_ENGINEER: Perspective(
            type=PerspectiveType.DEVOPS_ENGINEER,
            name="DevOps Engineer",
            system_prompt_injection=(
                "You are reviewing this task through the lens of a DevOps Engineer. "
                "Evaluate deployability: Docker compatibility, environment variable usage, "
                "health check endpoints, graceful shutdown, resource limits, and CI/CD pipeline impact. "
                "Ensure the change is rollback-safe."
            ),
            evaluation_criteria=[
                "No hardcoded environment-specific values",
                "Health/readiness endpoints exist",
                "Graceful shutdown implemented",
                "Docker image is minimal and secure",
                "Change is backward compatible or migration path exists",
            ],
        ),
    }

    @classmethod
    def get(cls, perspective_type: PerspectiveType) -> Perspective:
        if perspective_type not in cls._registry:
            raise ValueError(f"Perspective '{perspective_type}' not found in library.")
        return cls._registry[perspective_type]

    @classmethod
    def create_custom(cls, name: str, injection: str, criteria: list[str], domain: str) -> Perspective:
        return Perspective(
            type=PerspectiveType.DOMAIN_EXPERT,
            name=name,
            system_prompt_injection=injection,
            evaluation_criteria=criteria,
            custom_domain=domain,
        )

    @classmethod
    def all(cls) -> list[Perspective]:
        return list(cls._registry.values())
