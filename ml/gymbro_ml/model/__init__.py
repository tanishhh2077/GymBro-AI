"""Compact learned-model scaffold for experiment E7 (offline, CPU only).

PyTorch is imported only inside this package. Everything trained here on
synthetic data checks training mechanics; it is not accuracy evidence and does
not pass gate G4. `synthetic` uses the standard library only so its generator
works without PyTorch.
"""
