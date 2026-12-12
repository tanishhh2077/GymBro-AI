from collections.abc import AsyncIterator
from contextlib import asynccontextmanager

from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware

from app.admin import ensure_admin
from app.coach.errors import CoachError, coach_error_handler
from app.config import settings
from app.db import SessionLocal
from app.middleware import OriginCheckMiddleware, RequestSizeLimitMiddleware
from app.routers import (
    activities,
    admin,
    auth,
    coach,
    feedback,
    goals,
    health,
    me,
    planned_workouts,
    plans,
    samples,
    training,
)


@asynccontextmanager
async def lifespan(_app: FastAPI) -> AsyncIterator[None]:
    """Start-up code, which runs once before the backend answers any request.

    It sets up the admin account from ADMIN_EMAIL and ADMIN_PASSWORD (app/admin.py).
    """
    with SessionLocal() as db:
        ensure_admin(db, settings.admin_email, settings.admin_password)
    yield


def create_app() -> FastAPI:
    app = FastAPI(title="Vega API", lifespan=lifespan)
    # Starlette runs the middleware added last first, so a request passes these three
    # from the bottom one up, before FastAPI's exception handling and the endpoints:
    # 1. CORSMiddleware answers the browser's CORS preflight (OPTIONS) by itself and adds
    #    CORS headers to every answer for an allowed origin, including a 413 from step 3,
    #    so a frontend on another origin can read why its request failed.
    # 2. OriginCheckMiddleware refuses a request that changes data when another site
    #    started it (CSRF), before anything reads the request's body.
    # 3. RequestSizeLimitMiddleware sits closest to the endpoints because it watches the
    #    body while the endpoint reads it; an over-limit Content-Length is still refused
    #    at once, before routing, the session lookup or any reading.
    app.add_middleware(RequestSizeLimitMiddleware)
    app.add_middleware(OriginCheckMiddleware, allowed_origins=settings.cors_origin_list)
    app.add_middleware(
        CORSMiddleware,
        allow_origins=settings.cors_origin_list,
        allow_methods=["*"],
        allow_headers=["*"],
    )
    app.add_exception_handler(CoachError, coach_error_handler)
    app.include_router(health.router)
    app.include_router(auth.router)
    app.include_router(activities.router)
    app.include_router(goals.router)
    app.include_router(me.router)
    app.include_router(feedback.router)
    app.include_router(admin.router)
    app.include_router(training.router)
    app.include_router(samples.router)
    app.include_router(coach.router)
    app.include_router(plans.router)
    app.include_router(planned_workouts.router)
    return app


app = create_app()
