"""Compact temporal convolutional network (TCN) for per-frame phase logits.

A TCN slides small 1-D convolution filters along time. Each residual block
uses two convolutions with the same dilation (gap between filter taps); the
dilation doubles per block (1, 2, 4, ...) so the context each output frame
sees grows exponentially with depth while the parameter count stays small.

The default is non-causal: an output frame sees frames before and after it,
which suits offline full-clip analysis. Live or streaming use would need
`causal=True` (left padding only) and its own evaluation; the two are not
interchangeable.

Padding correctness: convolutions pad each sequence edge with zeros. In a
batch, a shorter sequence is followed by padded positions; after the first
layer those positions would hold bias/activation values rather than zeros, so
a valid frame near the end would see different context alone versus batched.
`forward` therefore re-zeroes padded positions after every convolution, which
makes the logits at valid frames independent of batch composition.
"""
from __future__ import annotations

import torch
from torch import nn
from torch.nn import functional as F

from ..contracts import PHASE_LABELS, ContractError


class _CausalOrCenteredConv(nn.Module):
    def __init__(self, cin: int, cout: int, kernel_size: int, dilation: int, causal: bool):
        super().__init__()
        span = (kernel_size - 1) * dilation
        self.pad = (span, 0) if causal else (span // 2, span // 2)
        self.conv = nn.Conv1d(cin, cout, kernel_size, dilation=dilation)

    def forward(self, x: torch.Tensor) -> torch.Tensor:
        return self.conv(F.pad(x, self.pad))


class _ResidualBlock(nn.Module):
    def __init__(self, cin: int, cout: int, kernel_size: int, dilation: int, dropout: float, causal: bool):
        super().__init__()
        self.conv1 = _CausalOrCenteredConv(cin, cout, kernel_size, dilation, causal)
        self.conv2 = _CausalOrCenteredConv(cout, cout, kernel_size, dilation, causal)
        self.dropout = nn.Dropout(dropout)
        self.residual = nn.Conv1d(cin, cout, 1) if cin != cout else nn.Identity()

    def forward(self, x: torch.Tensor, keep: torch.Tensor) -> torch.Tensor:
        h = self.dropout(F.relu(self.conv1(x))) * keep
        h = self.dropout(F.relu(self.conv2(h))) * keep
        return F.relu(h + self.residual(x)) * keep


class CompactTCN(nn.Module):
    def __init__(
        self,
        in_channels: int,
        hidden_channels: int = 32,
        levels: int = 4,
        kernel_size: int = 3,
        dropout: float = 0.1,
        num_classes: int = len(PHASE_LABELS),
        causal: bool = False,
    ):
        super().__init__()
        for name, value in (("in_channels", in_channels), ("hidden_channels", hidden_channels),
                            ("levels", levels), ("num_classes", num_classes)):
            if not isinstance(value, int) or value < 1:
                raise ContractError("model", f"{name} must be a positive integer, got {value!r}")
        if not isinstance(kernel_size, int) or kernel_size < 2:
            raise ContractError("model", f"kernel_size must be an integer >= 2, got {kernel_size!r}")
        if not causal and kernel_size % 2 == 0:
            raise ContractError("model", "a non-causal TCN needs an odd kernel_size so padding is symmetric")
        if not (0.0 <= dropout < 1.0):
            raise ContractError("model", f"dropout must be in [0, 1), got {dropout!r}")
        self.in_channels = in_channels
        self.kernel_size = kernel_size
        self.levels = levels
        self.causal = causal
        self.blocks = nn.ModuleList(
            _ResidualBlock(in_channels if i == 0 else hidden_channels, hidden_channels, kernel_size, 2**i, dropout, causal)
            for i in range(levels)
        )
        self.classifier = nn.Conv1d(hidden_channels, num_classes, 1)

    def receptive_field(self) -> int:
        """Input frames that can influence one output frame: 1 + sum of 2*(k-1)*d."""
        return 1 + sum(2 * (self.kernel_size - 1) * 2**i for i in range(self.levels))

    def parameter_count(self) -> int:
        return sum(p.numel() for p in self.parameters())

    def forward(self, x: torch.Tensor, lengths: torch.Tensor | None = None) -> torch.Tensor:
        """x [B, in_channels, T] float, lengths [B] (default: all T) -> logits [B, classes, T].

        Logits at padded positions (t >= lengths[b]) are meaningless and must
        be excluded by the caller (the loss uses IGNORE_INDEX targets there).
        """
        if x.dim() != 3 or x.shape[1] != self.in_channels or x.shape[2] == 0:
            raise ContractError(
                "model input",
                f"expected [batch, {self.in_channels}, time>0], got {list(x.shape)}; "
                "encode features with gymbro_ml.model.inputs.encode_sequence and collate",
            )
        b, _, t = x.shape
        if lengths is None:
            lengths = torch.full((b,), t, dtype=torch.long)
        if lengths.shape != (b,) or int(lengths.min()) < 1 or int(lengths.max()) > t:
            raise ContractError("model input", f"lengths must have shape [{b}] with values in 1..{t}")
        keep = (torch.arange(t, device=x.device)[None, :] < lengths[:, None].to(x.device)).to(x.dtype)[:, None, :]
        h = x * keep
        for block in self.blocks:
            h = block(h, keep)
        return self.classifier(h)
