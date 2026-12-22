import gc

import torch


def torch_clear_memory():
    # collect first, so memory held by reference cycles can be released too
    gc.collect()
    try:
        if torch.cuda.is_available():
            torch.cuda.empty_cache()
    except Exception:
        pass
