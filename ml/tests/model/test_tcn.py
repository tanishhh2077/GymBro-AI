import pytest

torch = pytest.importorskip("torch")

from gymbro_ml.contracts import PHASE_LABELS, ContractError  # noqa: E402
from gymbro_ml.model.inputs import collate  # noqa: E402
from gymbro_ml.model.tcn import CompactTCN  # noqa: E402


def _model(**kw):
    torch.manual_seed(0)
    args = dict(in_channels=7, hidden_channels=16, levels=3, kernel_size=3, dropout=0.0)
    args.update(kw)
    return CompactTCN(**args).eval()


def test_forward_shape_dtype_and_default_size():
    model = _model()
    out = model(torch.randn(2, 7, 40))
    assert out.shape == (2, len(PHASE_LABELS), 40) and out.dtype == torch.float32
    default = CompactTCN(in_channels=7)
    # Defaults stay compact: tens of thousands of parameters at most.
    assert default.parameter_count() < 50_000
    assert default.parameter_count() == sum(p.numel() for p in default.parameters())


@pytest.mark.parametrize("levels, kernel, causal", [(3, 3, False), (4, 5, False), (3, 2, True)])
def test_receptive_field_matches_formula_and_gradient_support(levels, kernel, causal):
    model = _model(levels=levels, kernel_size=kernel, causal=causal)
    rf = model.receptive_field()
    assert rf == 1 + 2 * (kernel - 1) * (2**levels - 1)
    # Positive weights keep every ReLU active, so the gradient support of one
    # output frame is exactly its receptive field.
    with torch.no_grad():
        for name, p in model.named_parameters():
            p.fill_(0.05 if "weight" in name else 0.01)
    t, center = 4 * rf, 2 * rf
    x = torch.ones(1, 7, t, requires_grad=True)
    model(x)[0, 0, center].backward()
    support = (x.grad[0].abs().sum(0) > 0).nonzero().flatten()
    assert int(support.max() - support.min()) + 1 == rf
    if causal:
        assert int(support.max()) == center
    else:
        assert int(support.min()) == center - (rf - 1) // 2


def test_padding_invariance_with_lengths():
    model = _model()
    torch.manual_seed(1)
    short, long_ = torch.randn(7, 10), torch.randn(7, 25)
    alone = model(short[None])[0]
    x, _, lengths = collate([(short, torch.zeros(10, dtype=torch.long)), (long_, torch.zeros(25, dtype=torch.long))])
    batched = model(x, lengths)[0, :, :10]
    assert torch.allclose(alone, batched, atol=1e-5)
    # Without lengths, padded positions carry activations into valid frames.
    assert not torch.allclose(alone, model(x)[0, :, :10], atol=1e-5)


def test_rejects_wrong_input_shape_and_bad_settings():
    model = _model()
    with pytest.raises(ContractError, match=r"expected \[batch, 7, time>0\]"):
        model(torch.randn(1, 5, 10))
    with pytest.raises(ContractError, match="lengths"):
        model(torch.randn(1, 7, 10), torch.tensor([11]))
    with pytest.raises(ContractError, match="odd kernel_size"):
        CompactTCN(in_channels=7, kernel_size=4)
    with pytest.raises(ContractError, match="dropout"):
        CompactTCN(in_channels=7, dropout=1.0)
