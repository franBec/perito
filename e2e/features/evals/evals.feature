@evals @flow:evals
Feature: Eval suite dashboard

  Scenario: Advisor reviews the latest eval run
    Given I am on the login page
    When I sign in with the demo password
    Then I see the claims desk
    When I open the evals page
    Then I see the eval run status "Completed"
    And I see the eval mode "Fixture"
    And I see the eval pass rate "18/18"
    And I see the eval metric "Field accuracy"
    And I see the eval metric "Checklist F1"
    And I see the eval metric "Escalation precision / recall"
    And I see the eval metric "Average latency"
    And I see the eval metric "Average cost"
    And I see the eval case "clean-01" as "Passed"
    And I see the eval case "broken-01" as "Passed"
    And I do not see an eval case failure
    When I open the eval case claim "clean-01"
    Then I see the eval case badge
    When I open the claims list
    Then I do not see the eval claim "Eval clean-01: colisão traseira"
