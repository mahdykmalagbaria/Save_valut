from django.urls import path

from . import privacy, views

urlpatterns = [
    path("auth/config/", views.Config.as_view()),
    path("auth/demo/", views.Demo.as_view()),
    path("auth/register/", views.Register.as_view()),
    path("auth/login/", views.PasswordLogin.as_view()),
    path("auth/google/", views.Google.as_view()),
    path("auth/refresh/", views.Refresh.as_view()),
    path("auth/logout/", views.Logout.as_view()),
    path("auth/me/", views.Me.as_view()),
    path("auth/sessions/", views.Sessions.as_view()),
    path("auth/sessions/<uuid:pk>/", views.RevokeSession.as_view()),
    path("auth/forgot/", views.Forgot.as_view()),
    path("auth/reset/", views.Reset.as_view()),
    path("auth/verify/", views.Verify.as_view()),
    path("auth/resend/", views.Resend.as_view()),
    path("auth/totp/setup/", views.SetupTotp.as_view()),
    path("auth/totp/enable/", views.EnableTotp.as_view()),
    path("auth/totp/disable/", views.DisableTotp.as_view()),
    path("auth/export/", privacy.ExportAccount.as_view()),
    path("auth/delete/", privacy.DeleteAccount.as_view()),
]
