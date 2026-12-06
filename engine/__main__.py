import sys

if sys.argv[1:2] == ["payments"]:  # its own CLI, so engine/run.py (a hot file) stays as it is
    from engine.payment_run import main as payments
    payments(sys.argv[2:])
else:
    from engine.run import main
    main()
