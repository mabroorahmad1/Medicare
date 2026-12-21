from fastapi import APIRouter

from app.api.v1.appointments import router as appointments_router
from app.api.v1.auth import router as auth_router
from app.api.v1.availability import router as availability_router
from app.api.v1.catalogue import router as catalogue_router
from app.api.v1.staff import router as staff_router

api_router = APIRouter()
api_router.include_router(auth_router)
api_router.include_router(catalogue_router)
api_router.include_router(availability_router)
api_router.include_router(appointments_router)
api_router.include_router(staff_router)
